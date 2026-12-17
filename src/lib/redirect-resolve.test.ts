import test from "node:test";
import assert from "node:assert/strict";
import { cleanPath, mergeQueries, normaliseRules, resolveRule, withIncomingQuery, RESERVED, FILE_LIKE } from "./redirect-resolve";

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

// ---- campaign parameters: merged, never lost (final targeted correction)
test("a destination's own query and the visitor's campaign parameters are both kept; the destination wins a clash", () => {
  assert.equal(withIncomingQuery("/contact?source=legacy", "?utm_source=linkedin&utm_campaign=gitex"), "/contact?source=legacy&utm_source=linkedin&utm_campaign=gitex");
  assert.equal(withIncomingQuery("/contact?source=legacy", "?source=linkedin&utm_source=li"), "/contact?source=legacy&utm_source=li");
  assert.equal(withIncomingQuery("/contact", "?utm_source=li"), "/contact?utm_source=li");
  assert.equal(withIncomingQuery("/contact?source=legacy", ""), "/contact?source=legacy");
  assert.equal(withIncomingQuery("/contact", ""), "/contact");
  assert.equal(withIncomingQuery("/contact", "?"), "/contact");
});
test("repeated visitor values stay repeated; encoded values are copied as written (no double encoding)", () => {
  assert.equal(withIncomingQuery("/work?a=1", "?tag=a&tag=b&tag=c"), "/work?a=1&tag=a&tag=b&tag=c");
  assert.equal(withIncomingQuery("/work", "?utm_campaign=gitex%202025&q=a%26b%3Dc&p=100%25&plus=a+b"), "/work?utm_campaign=gitex%202025&q=a%26b%3Dc&p=100%25&plus=a+b");
  assert.equal(withIncomingQuery("/work?note=a%20b", "?utm_term=%E2%9C%93"), "/work?note=a%20b&utm_term=%E2%9C%93");
  // a name written in encoded form still counts as the same name for the clash rule
  assert.equal(withIncomingQuery("/work?utm%5Fsource=dest", "?utm_source=visitor&utm_medium=m"), "/work?utm%5Fsource=dest&utm_medium=m");
  assert.equal(withIncomingQuery("/work?flag", "?flag=1&other"), "/work?flag&other");
});
test("a fragment on the destination is kept, after the merged query", () => {
  assert.equal(withIncomingQuery("/contact?x=1#form", "?utm_source=li"), "/contact?x=1&utm_source=li#form");
  assert.equal(withIncomingQuery("/contact#form", "?utm_source=li"), "/contact?utm_source=li#form");
  assert.equal(withIncomingQuery("/contact#form", ""), "/contact#form");
});
test("an external destination never receives the visitor's parameters", () => {
  assert.equal(withIncomingQuery("https://www.example.org/page?x=1", "?utm_source=li"), "https://www.example.org/page?x=1");
  assert.equal(withIncomingQuery("//evil.example/x", "?a=1"), "//evil.example/x"); // not an internal address: left exactly as it is (the rule loader refuses it anyway)
});
test("parameters on rules passed on the way are kept in a chain: the last rule wins, then the earlier ones, then the visitor", () => {
  const rules = rows([["/a", "/b?x=1&k=A"], ["/b", "/c?y=2&k=B#form"]]);
  const r = resolveRule(rules, "/a/");
  assert.equal(r?.target, "/c?y=2&k=B&x=1#form");
  assert.equal(withIncomingQuery(r!.target, "?z=3&k=visitor&x=visitor"), "/c?y=2&k=B&x=1&z=3#form");
  assert.equal(resolveRule(rows([["/a", "/b#one"], ["/b", "/c"]]), "/a")?.target, "/c#one");
  assert.equal(resolveRule(rows([["/a", "/b?x=1"], ["/b", "/c"]]), "/a")?.target, "/c?x=1");
});
test("one hop is kept: merging adds parameters, never a second redirect, and a loop with queries is still ignored", () => {
  const rules = rows([["/a", "/b?x=1"], ["/b", "/a?y=2"]]);
  assert.equal(resolveRule(rules, "/a"), null);
  assert.deepEqual(mergeQueries(["a=1&a=2", "a=3&b=4", "b=5&c=6"]), "a=1&a=2&b=4&c=6");
});
