const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { normalizeArabicText } = require("../lib/helpers");
const RULES = require("../lib/store-rules");

// Data-quality checks on the shipped branch rules: catches typos and
// copy-paste mistakes that would silently route tickets to the wrong branch.
describe("store rules data", () => {
  test("every rule has an id and either keys or condition", () => {
    for (const rule of RULES) {
      assert.ok(rule.id && typeof rule.id === "string", "rule without an id");
      assert.ok(
        Array.isArray(rule.keys) || typeof rule.condition === "function",
        `rule "${rule.id}" has neither keys nor condition`
      );
    }
  });

  test("branch ids are unique", () => {
    const ids = RULES.map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  test("no key is empty", () => {
    for (const rule of RULES) {
      for (const key of rule.keys || []) {
        assert.ok(normalizeArabicText(key).length > 0, `empty key in "${rule.id}"`);
      }
    }
  });

  test("no key is shared by two different branches", () => {
    const owner = new Map();
    for (const rule of RULES) {
      for (const key of rule.keys || []) {
        const k = normalizeArabicText(key);
        if (owner.has(k) && owner.get(k) !== rule.id) {
          assert.fail(`key "${key}" belongs to both "${owner.get(k)}" and "${rule.id}"`);
        }
        owner.set(k, rule.id);
      }
    }
  });
});
