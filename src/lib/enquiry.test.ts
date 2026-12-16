import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEnquiry, makeReference } from "./enquiry.ts";

const good = {
  submissionId: "3f1c2b6e-8a44-4c0e-9a77-0d9f2d5b1a10",
  region: "europe",
  name: "Ada Lovelace",
  email: "ada@example.com",
  message: "We are planning an exhibition stand in Warsaw.",
  technologies: ["tri-helix", "tri-helix", "touch-and-throw"],
};

test("accepts a valid enquiry and de-duplicates technologies", () => {
  const r = parseEnquiry(good);
  assert.ok(r.ok && !r.honeypot);
  if (r.ok && !r.honeypot) assert.deepEqual(r.value.technologies, ["tri-helix", "touch-and-throw"]);
});

test("requires name, email, message and a team", () => {
  const r = parseEnquiry({ submissionId: good.submissionId });
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ["email", "message", "name", "region"]);
});

test("rejects bad email, short message, bad enums and slugs", () => {
  const r = parseEnquiry({ ...good, email: "nope", message: "hi", budget: "free", technologies: ["../x"] });
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.ok(r.errors.email && r.errors.message && r.errors.budget && r.errors.technologies);
  }
});

test("honeypot short-circuits without errors", () => {
  const r = parseEnquiry({ ...good, website: "http://spam" });
  assert.deepEqual(r, { ok: true, honeypot: true });
});

test("rejects oversize message and non-objects", () => {
  assert.equal(parseEnquiry({ ...good, message: "x".repeat(5001) }).ok, false);
  assert.equal(parseEnquiry(null).ok, false);
  assert.equal(parseEnquiry("str").ok, false);
});

test("reference format", () => {
  const ref = makeReference((n) => new Uint8Array(n).map((_, i) => i * 7));
  assert.match(ref, /^ENQ-[A-Z2-9]{8}$/);
});

test("reference project: shape-checked, optional, and kept out when malformed", () => {
  const a = parseEnquiry({ ...good, referenceProject: "whx" });
  assert.ok(a.ok && !a.honeypot && a.value.referenceProject === "whx");
  const none = parseEnquiry(good);
  assert.ok(none.ok && !none.honeypot && none.value.referenceProject === null);
  const empty = parseEnquiry({ ...good, referenceProject: "" });
  assert.ok(empty.ok && !empty.honeypot && empty.value.referenceProject === null);
  for (const bad of ["../etc", "Has Space", 12, "a".repeat(61), ["whx"]]) {
    const r = parseEnquiry({ ...good, referenceProject: bad });
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.errors.referenceProject);
  }
});

test("reference project: stored with its stable id and title, read back; a long technology list is kept whole", async () => {
  const { referencePath, parseReferencePath, enquiryTechnologies, overflowPath, parseEnquiry, MAX_ENQUIRY_TECH } = await import("./enquiry.ts");
  const id = "3f0c2a8e-1b7d-4c55-9e21-0a1b2c3d4e5f";
  for (const title of ["World Health Expo (WHX)", "Tom & Jerry = 100% #1?", "Poznań: wystawa „Światło”", "  spaced   out  "]) {
    const path = referencePath("whx-2026", title, { id });
    assert.deepEqual(parseReferencePath(path), { slug: "whx-2026", title: title.replace(/\s+/g, " ").trim(), id });
  }
  for (const other of [null, undefined, "", "/contact", "/work/whx", "/contact?region=ksa", "/contact?project=Bad Slug", "https://x.test/contact?project=whx"]) assert.equal(parseReferencePath(other), null);
  assert.deepEqual(parseReferencePath("/contact?project=whx"), { slug: "whx", title: "whx" }, "older enquiries without an id still read");
  assert.deepEqual(parseReferencePath("/contact?project=whx&title=WHX&id=not-an-id"), { slug: "whx", title: "WHX" });
  // The column holds twelve; the rest travels with the reference (or alone) and the full list is read back in order, without duplicates.
  const all = Array.from({ length: 15 }, (_, i) => `tech-${i + 1}`);
  assert.deepEqual(enquiryTechnologies(all.slice(0, 12), referencePath("ghe", "GHE", { id, also: all.slice(12) })), all);
  assert.deepEqual(enquiryTechnologies(all.slice(0, 12), overflowPath(all.slice(12))), all);
  assert.deepEqual(enquiryTechnologies(["a"], "/contact?also=a,Bad Slug,b"), ["a", "b"]);
  assert.deepEqual(enquiryTechnologies(["a"], "/contact"), ["a"]);
  assert.deepEqual(enquiryTechnologies(null, null), []);
  // Limits are stated, not applied silently.
  const base = { submissionId: "3f0c2a8e-1b7d-4c55-9e21-0a1b2c3d4e5f", region: "uae", name: "N", email: "n@client.test", message: "A long enough message." };
  const ok = parseEnquiry({ ...base, technologies: Array.from({ length: 13 }, (_, i) => `t-${i}`), referenceProject: "ghe", referenceProjectId: id.toUpperCase() });
  assert.ok(ok.ok && !ok.honeypot && ok.value.technologies.length === 13 && ok.value.referenceProjectId === id, "thirteen technologies are accepted");
  const many = parseEnquiry({ ...base, technologies: Array.from({ length: MAX_ENQUIRY_TECH + 2 }, (_, i) => `t-${i}`) });
  assert.ok(!many.ok && /up to 40 technologies.*deselect 2/.test(many.errors.technologies ?? ""));
  const bad = parseEnquiry({ ...base, referenceProjectId: "nope" });
  assert.ok(!bad.ok && bad.errors.referenceProject);
});

test("reference identity: the id decides; a slug alone is trusted only on evidence", async () => {
  const { resolveReference } = await import("./enquiry.ts");
  const A = { id: "11111111-1111-4111-8111-111111111111", slug: "whx-2026" }, B = { id: "22222222-2222-4222-8222-222222222222", slug: "whx" }, S = { slug: "starter" };
  const projects = [A, B, S];
  assert.equal(resolveReference(projects, {}, "whx", A.id), A, "renamed project: found by id although the link still says the old slug, which B now holds");
  assert.equal(resolveReference(projects, {}, "whx", "33333333-3333-4333-8333-333333333333"), undefined, "unknown or unpublished id: nothing, never the slug's present holder");
  assert.equal(resolveReference(projects, {}, "whx", "nope"), undefined);
  assert.equal(resolveReference(projects, {}, "starter", null), S, "older link: exact slug of a published project");
  assert.equal(resolveReference(projects, { "old-whx": "whx-2026" }, "old-whx", null), A, "older link: old slug followed through its redirect");
  assert.equal(resolveReference(projects, { whx: "" }, "whx", null), undefined, "older link to a reused slug with conflicting evidence: not trusted");
  assert.equal(resolveReference(projects, { gone: "" }, "gone", null), undefined);
  for (const s of ["missing", "", null, undefined, "Bad Slug", "constructor", "__proto__"]) assert.equal(resolveReference(projects, {}, s, null), undefined);
});

test("source path: the submitted value is untrusted; metadata comes from the server only", async () => {
  const { cleanSourcePath, storedSourcePath, parseReferencePath, enquiryTechnologies } = await import("./enquiry.ts");
  assert.equal(cleanSourcePath("/contact"), "/contact");
  assert.equal(cleanSourcePath("/work/some-project"), "/work/some-project");
  assert.equal(cleanSourcePath("/contact?project=fake&title=Injected&also=a,b#x"), "/contact", "query and fragment are discarded");
  assert.equal(cleanSourcePath("/contact#also=a"), "/contact");
  for (const bad of ["//evil.test/contact", "https://evil.test/contact", "contact", "/con tact", "/contact<script>", "/a\\b", "/" + "a".repeat(200), "", null, undefined, 5, {}]) assert.equal(cleanSourcePath(bad), null, String(bad));
  // No reference, rejected reference: nothing the visitor sent can be read back as a reference project or as technologies.
  const forged = "/contact?project=secret-draft&id=11111111-1111-4111-8111-111111111111&title=Injected%20title&also=fake-one,fake-two";
  const plain = storedSourcePath(forged, undefined, []);
  assert.equal(plain, "/contact");
  assert.equal(parseReferencePath(plain), null);
  assert.deepEqual(enquiryTechnologies(["a"], plain), ["a"]);
  assert.equal(storedSourcePath("javascript:alert(1)", undefined, []), null);
  // With a validated project or a validated overflow, the server's own values are stored and the submitted text plays no part.
  const real = storedSourcePath(forged, { slug: "ghe", title: "GHE", id: "22222222-2222-4222-8222-222222222222" }, ["m", "n"]);
  assert.deepEqual(parseReferencePath(real), { slug: "ghe", title: "GHE", id: "22222222-2222-4222-8222-222222222222" });
  assert.deepEqual(enquiryTechnologies(["a"], real), ["a", "m", "n"]);
  assert.equal(storedSourcePath(forged, undefined, ["m"]), "/contact?also=m");
  // Enquiries stored before this rule keep reading as they did.
  assert.deepEqual(parseReferencePath("/contact?project=whx&title=WHX"), { slug: "whx", title: "WHX" });
});
