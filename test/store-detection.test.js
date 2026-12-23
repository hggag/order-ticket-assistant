const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { normalizeArabicText, detectStore, resolveStore } = require("../lib/helpers");

const n = normalizeArabicText;

// Small, self-contained fixture so these tests describe the ALGORITHM and do
// not break when the sample branch data changes.
const RULES = [
  {
    // compound rule: needs the district AND one of its sub-areas
    id: "North",
    condition: (addr) => addr.includes(n("المنطقة الشمالية")) && addr.includes(n("الحي الاول")),
  },
  { id: "Hills", keys: ["كمبوند التلال", "westhills"] },
  { id: "HillsGate", keys: ["بوابة 3 كمبوند التلال"] }, // longer key containing Hills' key
  { id: "Downtown", keys: ["وسط البلد", "الأوبرا"] },
];

describe("detectStore", () => {
  test("matches a simple keyword", () => {
    assert.equal(detectStore(n("شارع الأوبرا"), RULES), "Downtown");
  });

  test("longest match wins when one key contains another (regression)", () => {
    const addr = n("بوابة 3 كمبوند التلال");
    // Both "Hills" (short key) and "HillsGate" (long key) match; the specific one must win,
    // even though "Hills" is declared first.
    assert.equal(detectStore(addr, RULES), "HillsGate");
  });

  test("the shorter key still wins when the longer one is absent", () => {
    assert.equal(detectStore(n("كمبوند التلال المرحلة 2"), RULES), "Hills");
  });

  test("compound rule needs BOTH parts", () => {
    assert.equal(detectStore(n("المنطقة الشمالية"), RULES), ""); // district only
    assert.equal(detectStore(n("الحي الاول"), RULES), ""); // sub-area only
    assert.equal(detectStore(n("المنطقة الشمالية الحي الاول"), RULES), "North");
  });

  test("condition rules take priority over keyword rules", () => {
    const addr = n("المنطقة الشمالية الحي الاول بجوار الأوبرا");
    assert.equal(detectStore(addr, RULES), "North");
  });

  test("is case-insensitive for Latin keys", () => {
    assert.equal(detectStore(n("WestHills Gate 3"), RULES), "Hills");
  });

  test("tolerates Arabic spelling variants (hamza / taa marbuta)", () => {
    // Address typed with plain alef; rule written with hamza.
    assert.equal(detectStore(n("شارع الاوبرا"), RULES), "Downtown");
  });

  test("returns an empty string when nothing matches", () => {
    assert.equal(detectStore(n("شارع غير معروف"), RULES), "");
  });

  test("returns an empty string for an empty address", () => {
    assert.equal(detectStore("", RULES), "");
  });
});

describe("resolveStore", () => {
  test("returns the branch when only one candidate matches", () => {
    assert.equal(resolveStore(["وسط البلد", "نص عشوائي"], RULES), "Downtown");
  });

  test("returns the branch when several candidates agree", () => {
    assert.equal(resolveStore(["وسط البلد", "شارع الأوبرا"], RULES), "Downtown");
  });

  test("returns an empty string when candidates disagree (ambiguity)", () => {
    assert.equal(resolveStore(["وسط البلد", "كمبوند التلال"], RULES), "");
  });

  test("returns an empty string when nothing matches or input is empty", () => {
    assert.equal(resolveStore(["لا شيء"], RULES), "");
    assert.equal(resolveStore([], RULES), "");
    assert.equal(resolveStore(undefined, RULES), "");
  });
});
