const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { pickPhone, isStrictPhone } = require("../lib/helpers");

describe("isStrictPhone", () => {
  test("accepts an 11-digit mobile number starting with 01", () => {
    assert.equal(isStrictPhone("01012345678"), true);
  });

  test("ignores spaces inside the number", () => {
    assert.equal(isStrictPhone("010 1234 5678"), true);
  });

  test("rejects wrong length", () => {
    assert.equal(isStrictPhone("0101234567"), false); // 10 digits
    assert.equal(isStrictPhone("010123456789"), false); // 12 digits
  });

  test("rejects numbers that do not start with 01", () => {
    assert.equal(isStrictPhone("02123456789"), false);
  });

  test("rejects international format and non-numeric text", () => {
    assert.equal(isStrictPhone("+201012345678"), false);
    assert.equal(isStrictPhone("abc"), false);
    assert.equal(isStrictPhone(""), false);
  });
});

describe("pickPhone", () => {
  test("a strict phone wins over an earlier order-number-like value (regression)", () => {
    // Order numbers also look like "digits only" and usually appear first on the page.
    const texts = ["12345678", "01012345678"];
    assert.equal(pickPhone({ texts }), "01012345678");
  });

  test("falls back to a loose number when no strict phone exists", () => {
    assert.equal(pickPhone({ texts: ["0223456789"] }), "0223456789");
  });

  test("strips whitespace from the chosen value", () => {
    assert.equal(pickPhone({ texts: ["010 1234 5678"] }), "01012345678");
  });

  test("uses the dedicated phone input when the page text has no phone", () => {
    assert.equal(pickPhone({ texts: ["hello"], phoneInputValue: "01112345678" }), "01112345678");
  });

  test("uses any input value that is a strict phone as a last resort", () => {
    assert.equal(pickPhone({ texts: [], inputValues: ["abc", "01212345678"] }), "01212345678");
  });

  test("strict match in an input beats a loose match in page text", () => {
    assert.equal(pickPhone({ texts: ["99999999"], inputValues: ["01512345678"] }), "01512345678");
  });

  test("returns an empty string when nothing plausible is found", () => {
    assert.equal(pickPhone({ texts: ["abc", "12"], inputValues: ["x"] }), "");
    assert.equal(pickPhone({}), "");
    assert.equal(pickPhone(), "");
  });

  test("does not treat very short digit strings as phones", () => {
    assert.equal(pickPhone({ texts: ["1234"] }), "");
  });
});
