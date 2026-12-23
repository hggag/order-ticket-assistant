/**
 * Pure helper functions used by content.js.
 *
 * Everything in this file is free of DOM and `chrome.*` access on purpose, so
 * it can be unit-tested in plain Node (see /test). In the browser the same
 * file is loaded first by the content-script list in manifest.json and
 * exposes a single global: `CSHelperLib`.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api; // Node / tests
  } else {
    root.CSHelperLib = api; // content script
  }
})(typeof self !== "undefined" ? self : globalThis, function () {
  // ---------------------------------------------------------------------------
  // Text normalization
  // ---------------------------------------------------------------------------

  /**
   * Unifies Arabic letter variants (hamza forms, taa marbuta, alef maksura),
   * collapses whitespace and lower-cases Latin letters so address strings can
   * be compared reliably.
   */
  function normalizeArabicText(text) {
    return (text || "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  // ---------------------------------------------------------------------------
  // Phone number
  // ---------------------------------------------------------------------------

  const STRICT_PHONE_REGEX = /^01\d{9}$/; // Egyptian mobile: 11 digits starting with 01
  const GENERAL_PHONE_REGEX = /^[+]?\d{5,}$/; // any long-ish number (fallback only)

  const stripSpaces = (value) => String(value == null ? "" : value).replace(/\s/g, "");

  function isStrictPhone(value) {
    return STRICT_PHONE_REGEX.test(stripSpaces(value));
  }

  /**
   * Picks the customer's phone number from values collected off the page.
   *
   * A strict-format match ALWAYS wins over a loose one. Order numbers, IDs and
   * other digit-only strings also match the loose pattern, and they often
   * appear earlier on the page than the phone number.
   *
   * @param {object}   sources
   * @param {string[]} sources.texts           digit-only candidates from labels/spans/etc.
   * @param {string}   sources.phoneInputValue value of the dedicated phone input, if any
   * @param {string[]} sources.inputValues     values of every other input
   * @returns {string} the phone number, or "" when nothing plausible was found
   */
  function pickPhone({ texts = [], phoneInputValue = "", inputValues = [] } = {}) {
    const cleanTexts = texts.map(stripSpaces);
    const cleanPhoneInput = stripSpaces(phoneInputValue);
    const cleanInputs = inputValues.map(stripSpaces);

    // 1) Strict format, in order of trust
    for (const t of cleanTexts) if (STRICT_PHONE_REGEX.test(t)) return t;
    if (STRICT_PHONE_REGEX.test(cleanPhoneInput)) return cleanPhoneInput;
    for (const v of cleanInputs) if (STRICT_PHONE_REGEX.test(v)) return v;

    // 2) Loose fallback (e.g. landline / foreign number)
    for (const t of cleanTexts) if (GENERAL_PHONE_REGEX.test(t)) return t;
    if (GENERAL_PHONE_REGEX.test(cleanPhoneInput)) return cleanPhoneInput;

    return "";
  }

  // ---------------------------------------------------------------------------
  // Order number
  // ---------------------------------------------------------------------------

  /** Keeps the digits of a label such as "Order No. 12345"; rejects absurdly long results. */
  function parseOrderNumber(text) {
    const digits = String(text == null ? "" : text).replace(/[^0-9]/g, "").trim();
    return digits.length > 10 ? "" : digits;
  }

  // ---------------------------------------------------------------------------
  // Branch (store) detection
  // ---------------------------------------------------------------------------
  //
  // A rule is either:
  //   { id, condition: (normalizedAddress) => boolean }   custom logic
  //   { id, keys: [string, ...] }                         address substrings
  //

  /**
   * Matches ONE already-normalized address against the rules.
   *  - `condition` rules are checked first, in declared order.
   *  - `keys` rules are then checked all together and the LONGEST matching key
   *    wins, so a specific compound name beats a short generic district name
   *    that belongs to a different branch.
   * @returns {string} branch id or ""
   */
  function detectStore(cleanAddress, rules) {
    for (const rule of rules) {
      if (rule.condition && rule.condition(cleanAddress)) return rule.id;
    }

    let bestId = "";
    let bestLength = 0;
    for (const rule of rules) {
      if (!rule.keys) continue;
      for (const key of rule.keys) {
        const normalizedKey = normalizeArabicText(key);
        if (normalizedKey.length > bestLength && cleanAddress.includes(normalizedKey)) {
          bestId = rule.id;
          bestLength = normalizedKey.length;
        }
      }
    }
    return bestId;
  }

  /**
   * Checks every address candidate found on the page independently.
   *  - all matches agree (or only one candidate matched) => that branch
   *  - candidates disagree => "" so the agent chooses manually instead of the
   *    tool silently guessing wrong
   */
  function resolveStore(rawAddressCandidates, rules) {
    const matched = new Set();
    for (const raw of rawAddressCandidates || []) {
      const match = detectStore(normalizeArabicText(raw), rules);
      if (match) matched.add(match);
    }
    return matched.size === 1 ? [...matched][0] : "";
  }

  return {
    normalizeArabicText,
    isStrictPhone,
    pickPhone,
    parseOrderNumber,
    detectStore,
    resolveStore,
  };
});
