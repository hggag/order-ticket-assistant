const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { normalizeArabicText } = require("../lib/helpers");

describe("normalizeArabicText", () => {
  test("unifies hamza forms of alef", () => {
    assert.equal(normalizeArabicText("أحمد"), "احمد");
    assert.equal(normalizeArabicText("إحمد"), "احمد");
    assert.equal(normalizeArabicText("آحمد"), "احمد");
  });

  test("converts taa marbuta to haa", () => {
    assert.equal(normalizeArabicText("المنطقة"), "المنطقه");
  });

  test("converts alef maksura to yaa", () => {
    assert.equal(normalizeArabicText("مستشفى"), "مستشفي");
  });

  test("collapses repeated whitespace and trims", () => {
    assert.equal(normalizeArabicText("  شارع   النصر \n الجنوبي  "), "شارع النصر الجنوبي");
  });

  test("lower-cases Latin letters", () => {
    assert.equal(normalizeArabicText("WestHills"), "westhills");
  });

  test("is safe for empty / missing input", () => {
    assert.equal(normalizeArabicText(""), "");
    assert.equal(normalizeArabicText(null), "");
    assert.equal(normalizeArabicText(undefined), "");
  });

  test("is idempotent (normalizing twice changes nothing)", () => {
    const once = normalizeArabicText("  كمبوند   التلال، الأوبرا ");
    assert.equal(normalizeArabicText(once), once);
  });
});
