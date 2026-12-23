const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { parseOrderNumber } = require("../lib/helpers");

describe("parseOrderNumber", () => {
  test("extracts the digits from an Arabic heading", () => {
    assert.equal(parseOrderNumber("طلب رقم 123456"), "123456");
  });

  test("extracts the digits from surrounding noise", () => {
    assert.equal(parseOrderNumber("  طلب رقم #7890 (جديد) "), "7890");
  });

  test("accepts exactly 10 digits", () => {
    assert.equal(parseOrderNumber("1234567890"), "1234567890");
  });

  test("rejects values longer than 10 digits (probably not an order id)", () => {
    assert.equal(parseOrderNumber("طلب رقم 12345678901"), "");
  });

  test("returns an empty string when there are no digits", () => {
    assert.equal(parseOrderNumber("طلب رقم"), "");
  });

  test("is safe for empty / missing input", () => {
    assert.equal(parseOrderNumber(""), "");
    assert.equal(parseOrderNumber(null), "");
    assert.equal(parseOrderNumber(undefined), "");
  });
});
