/**
 * Store (branch) detection rules — SAMPLE DATA.
 *
 * Two rule shapes are supported:
 *   - `condition(addr)`: fully custom logic, useful when a branch match
 *     requires *combining* a general area name with a specific sub-area
 *     (e.g. "district X" AND "compound Y"), since either keyword alone is too
 *     ambiguous or collides with another branch.
 *   - `keys: [...]`: a flat list of address substrings that all map to the
 *     same branch. Evaluated with a "longest match wins" strategy (see
 *     detectStore in helpers.js) so a specific compound name doesn't lose to a
 *     shorter, more generic keyword belonging to a different branch.
 *
 * NOTE: this is a trimmed sample with invented names. A real deployment would
 * list every branch with many verified address variants each.
 *
 * Loaded after helpers.js; exposes the global `CSStoreRules` in the browser.
 */
(function (root, factory) {
  const isNode = typeof module === "object" && module.exports;
  const lib = isNode ? require("./helpers") : root.CSHelperLib;
  const rules = factory(lib);
  if (isNode) module.exports = rules;
  else root.CSStoreRules = rules;
})(typeof self !== "undefined" ? self : globalThis, function ({ normalizeArabicText }) {
  return [
    {
      // Example of a compound condition: "Branch North" only wins if the
      // address mentions BOTH the general district and one of its specific
      // sub-areas — a bare district match alone is too ambiguous.
      id: "Branch North",
      condition: (addr) => {
        const subAreaKeys = [
          "الحي الاول", "الحي الثاني", "الحي الثالث",
          "كمبوند النموذج", "شارع التجربة", "ميدان العينة",
        ];
        return (
          addr.includes(normalizeArabicText("المنطقة الشمالية")) &&
          subAreaKeys.some((k) => addr.includes(normalizeArabicText(k)))
        );
      },
    },
    {
      id: "Branch Downtown",
      keys: [
        "وسط البلد", "ميدان التحرير", "شارع طلعت حرب",
        "شارع قصر النيل", "الأوبرا", "عابدين",
      ],
    },
    {
      id: "Branch Riverside",
      keys: [
        "كورنيش النيل", "شارع النصر الجنوبي", "حي الكورنيش",
        "عمارات النيل", "ميدان الكورنيش",
      ],
    },
    {
      id: "Branch Hillside Compound",
      keys: [
        "كمبوند التلال", "بوابة 3 كمبوند التلال", "الحي التاسع كمبوند التلال",
        "westhills", "west hills",
      ],
    },
    {
      // "Dark store" naming convention example — a delivery-only branch that
      // covers a whole district, kept separate from the walk-in branch of
      // the same area.
      id: "Branch East Dark Store",
      condition: (addr) => addr.includes(normalizeArabicText("الحي الشرقي")),
    },
    {
      id: "Branch Airport Road",
      keys: [
        "طريق المطار", "ميدان المطار", "امتداد طريق المطار",
        "شارع الطيران", "مساكن المطار",
      ],
    },
  ];
});
