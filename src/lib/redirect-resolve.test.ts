import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPath, normaliseRules, resolveRule, RESERVED, FILE_LIKE } from "./redirect-resolve";

const rows = (list: [string, string, number?][]) => normaliseRules(list.map(([source_path, target, status_code = 301]) => ({ source_path, target, status_code })));

test("cleanPath: one form for every address", () => {
  assert.equal(cleanPath("/"), "/");
  assert.equal(cleanPath("/contact-us/"), "/contact-us");
  assert.equal(cleanPath("/contact-us//"), "/contact-us");
  assert.equal(cleanPath("/a//b/"), "/a/b");
  assert.equal(cleanPath("//example.org/"), "/example.org"); // never a protocol-relative address
  assert.equal(cleanPath("/work/cop30"), "/work/cop30");
});

test("a rule answers with or without a trailing slash, however its source was saved", () => {
  const rules = rows([["/contact-us", "/contact"], ["/saved-with-slash/", "/careers"]]);
  for (const p of ["/contact-us", "/contact-us/", "/contact-us//"]) assert.deepEqual(resolveRule(rules, p), { target: "/contact", status: 301 });
  for (const p of ["/saved-with-slash", "/saved-with-slash/"]) assert.deepEqual(resolveRule(rules, p), { target: "/careers", status: 301 });
  assert.equal(resolveRule(rules, "/contact"), null);
  assert.equal(resolveRule(rules, "/unknown/"), null);
});

test("the CMS status code is kept", () => {
  const rules = rows([["/a", "/x", 301], ["/b", "/x", 302], ["/c", "/x", 307], ["/d", "/x", 308]]);
  assert.deepEqual(["/a", "/b", "/c", "/d"].map((p) => resolveRule(rules, p)?.status), [301, 302, 307, 308]);
});

test("an internal destination is written in the site's one address form; its own query survives", () => {
  const rules = rows([["/old", "/company/"], ["/camp", "/project-brief/?source=legacy"], ["/frag", "/company/#team"]]);
  assert.equal(resolveRule(rules, "/old")?.target, "/company");
  assert.equal(resolveRule(rules, "/camp/")?.target, "/project-brief?source=legacy");
  assert.equal(resolveRule(rules, "/frag")?.target, "/company#team");
});

test("a chain in the table is followed here, to the final address, in one answer", () => {
  const rules = rows([["/a", "/b"], ["/b", "/c/"], ["/c", "/insights"]]);
  assert.deepEqual(resolveRule(rules, "/a/"), { target: "/insights", status: 301 });
  assert.deepEqual(resolveRule(rules, "/b"), { target: "/insights", status: 301 });
});

test("a chain with a temporary step is temporary as a whole", () => {
  assert.equal(resolveRule(rows([["/a", "/b", 301], ["/b", "/c", 302]]), "/a")?.status, 302);
  assert.equal(resolveRule(rows([["/a", "/b", 308], ["/b", "/c", 301]]), "/a")?.status, 308);
  assert.equal(resolveRule(rows([["/a", "/b", 301], ["/b", "/c", 307], ["/c", "/d", 302]]), "/a")?.status, 307);
});

test("loops and self-redirects are ignored, never followed", () => {
  const rules = rows([["/a", "/b"], ["/b", "/a"], ["/self", "/self/"], ["/self2", "/self2"], ["/in", "/a"]]);
  for (const p of ["/a", "/a/", "/b", "/self", "/self/", "/self2", "/in"]) assert.equal(resolveRule(rules, p), null, p);
});

test("a chain longer than the limit is ignored", () => {
  const list: [string, string][] = Array.from({ length: 14 }, (_, i) => [`/s${i}`, `/s${i + 1}`]);
  assert.equal(resolveRule(rows(list), "/s0"), null);
  assert.equal(resolveRule(rows(list), "/s5")?.target, "/s14");
});

test("the CMS, the APIs, framework files and files by name are never redirected by a rule", () => {
  const rules = rows([["/admin", "/x"], ["/admin/login", "/x"], ["/api/enquiry", "/x"], ["/_next/static/a.js", "/x"], ["/robots.txt", "/x"], ["/company-profile.pdf", "/x"], ["/ok", "/x"]]);
  assert.equal(rules.size, 1);
  for (const p of ["/admin", "/admin/", "/admin/login", "/api/enquiry", "/api/enquiry/", "/_next/static/a.js", "/robots.txt", "/sitemap.xml/", "/company-profile.pdf"]) assert.equal(resolveRule(rules, p), null, p);
  assert.ok(RESERVED.test("/admin") && RESERVED.test("/api/x") && !RESERVED.test("/administrator") && !RESERVED.test("/apiary"));
  assert.ok(FILE_LIKE.test("/a/b.PDF") && !FILE_LIKE.test("/technologies/tri-helix"));
});

test("a rule may not point at the CMS or an API", () => {
  const rules = rows([["/a", "/admin/login"], ["/b", "/api/enquiry"], ["/c", "/a"]]);
  for (const p of ["/a", "/b", "/c"]) assert.equal(resolveRule(rules, p), null);
});

test("external destinations: https only, never protocol-relative, and they end a chain", () => {
  const rules = rows([["/ext", "https://www.example.org/page"], ["/http", "http://www.example.org/"], ["/rel", "//evil.example/"], ["/js", "javascript:alert(1)"], ["/via", "/ext"], ["/back", "/\\evil.example"]]);
  assert.deepEqual(resolveRule(rules, "/ext/"), { target: "https://www.example.org/page", status: 301 });
  assert.equal(resolveRule(rules, "/via")?.target, "https://www.example.org/page");
  for (const p of ["/http", "/rel", "/js", "/back"]) assert.equal(resolveRule(rules, p), null, p);
});

test("unusable rows are dropped when the table is read", () => {
  const rules = normaliseRules([
    { source_path: "contact", target: "/contact", status_code: 301 },
    { source_path: "/teapot", target: "/contact", status_code: 418 },
    { source_path: "/dup", target: "/first", status_code: 301 },
    { source_path: "/dup/", target: "/second", status_code: 301 },
    { source_path: null as unknown as string, target: "/x", status_code: 301 },
  ]);
  assert.deepEqual([...rules.keys()], ["/dup"]);
  assert.equal(resolveRule(rules, "/dup")?.target, "/first");
});

test("nothing ever resolves to the homepage unless a rule says so", () => {
  const rules = rows([["/home-old", "/"]]);
  assert.equal(resolveRule(rules, "/home-old/")?.target, "/");
  assert.equal(resolveRule(rules, "/anything-else"), null);
  assert.equal(resolveRule(rules, "/"), null);
});
