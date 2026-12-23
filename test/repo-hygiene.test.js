const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

// Files that are ours (vendored libraries are skipped).
const OWN_FILES = [
  "manifest.json",
  "content.js",
  "README.md",
  "package.json",
  "lib/helpers.js",
  "lib/store-rules.js",
];

describe("manifest.json", () => {
  const manifest = JSON.parse(read("manifest.json"));

  test("is Manifest V3", () => {
    assert.equal(manifest.manifest_version, 3);
  });

  test("every content-script file exists", () => {
    for (const script of manifest.content_scripts.flatMap((c) => c.js)) {
      assert.ok(fs.existsSync(path.join(root, script)), `missing file: ${script}`);
    }
  });

  test("helpers are loaded before the code that uses them", () => {
    const [list] = manifest.content_scripts.map((c) => c.js);
    const idx = (f) => list.indexOf(f);
    assert.ok(idx("lib/helpers.js") !== -1 && idx("lib/helpers.js") < idx("lib/store-rules.js"));
    assert.ok(idx("lib/store-rules.js") < idx("content.js"));
  });

  test("requests only the permissions it needs", () => {
    assert.deepEqual(manifest.permissions, ["storage"]);
  });

  test("only targets placeholder (example) hosts", () => {
    for (const pattern of manifest.host_permissions) {
      assert.match(pattern, /\.example\.com\//, `not a placeholder host: ${pattern}`);
    }
  });
});

// Guard against accidentally committing internal data to a public repo.
describe("no internal data in the repository", () => {
  test("contains no real e-mail addresses", () => {
    const emails = [];
    for (const file of OWN_FILES) {
      for (const m of read(file).matchAll(/[\w.+-]+@([\w-]+\.)+[a-z]{2,}/gi)) emails.push(`${file}: ${m[0]}`);
    }
    const real = emails.filter((e) => !/@(example\.(com|org|net)|users\.noreply\.github\.com)/i.test(e));
    assert.deepEqual(real, []);
  });

  test("contains no URLs other than placeholders and well-known public sites", () => {
    const allowed = /(\.example\.com|github\.com|img\.shields\.io|nodejs\.org|developer\.chrome\.com)$/i;
    const offenders = [];
    for (const file of OWN_FILES) {
      for (const m of read(file).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
        if (!allowed.test(m[1])) offenders.push(`${file}: ${m[0]}`);
      }
    }
    assert.deepEqual(offenders, []);
  });

  test("contains none of the terms listed in FORBIDDEN_TERMS (optional, set locally)", (t) => {
    const terms = (process.env.FORBIDDEN_TERMS || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (terms.length === 0) return t.skip("set FORBIDDEN_TERMS=term1,term2 to enable");
    const hits = [];
    for (const file of OWN_FILES) {
      const text = read(file).toLowerCase();
      for (const term of terms) if (text.includes(term.toLowerCase())) hits.push(`${file}: ${term}`);
    }
    assert.deepEqual(hits, []);
  });
});
