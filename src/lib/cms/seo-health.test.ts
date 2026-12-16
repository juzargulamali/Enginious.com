// Run: node --import ./scripts/test/alias-hooks.mjs --test src/lib/cms/seo-health.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { regionalIssues, seoIssues } from "./seo-health.ts";
import type { HealthItem, HealthMedia, HealthRedirect, HealthSnapshot } from "./health-types.ts";
import type { ContentType, Data } from "./schema.ts";

const GOOD = "A plain description that is long enough to be useful in a search result and short enough to fit.";
let n = 0;
const item = (type: ContentType, slug: string, live: Data | null, extra: Partial<HealthItem> = {}): HealthItem => ({
  id: `id-${type}-${slug}`, type, slug, title: extra.title ?? `T ${slug} ${++n}`, status: live ? "published" : "draft", version: 2, publishedVersion: live ? 2 : null, updatedAt: "2026-12-01T00:00:00Z",
  sortOrder: 0, featured: false, draft: live ?? {}, live, liveSlug: live ? slug : null, liveTitle: live ? (extra.title ?? `T ${slug} ${n}`) : null, ...extra,
});
const img = (id: string, visibility = "public"): HealthMedia => ({ id, kind: "image", status: "approved", visibility, published: true, alt: "a", caption: null, title: null, width: 1600, height: 900, bytes: 1, mime: "image/webp" });
const redirect = (source_path: string, target: string, enabled = true): HealthRedirect => ({ source_path, target, enabled, automatic: false, status_code: 301 });
const ALL: ContentType[] = ["project", "technology", "solution", "company_section", "person", "region", "client", "testimonial", "article", "role", "faq", "setting", "page_seo"];
const snap = (items: HealthItem[], more: Partial<HealthSnapshot> = {}): HealthSnapshot => ({
  items, media: [img("share")], redirects: [], slugHistory: [], initialised: ALL,
  complete: { items: true, published: true, media: true, redirects: true, history: true, adoption: true }, ...more,
});
const codes = (xs: { code: string }[]) => xs.map((x) => x.code).sort();
const of = (xs: ReturnType<typeof seoIssues>, code: string) => xs.filter((x) => x.code === code);
// a project that passes every check: own description, public sharing image, linked to a technology
const fine = (slug: string, d: Data = {}) => item("project", slug, { summary: "s", seo_description: `${GOOD} ${slug}`, seo_image: "share", technologies: ["tech-a"], ...d });

test("a complete live page raises nothing; every issue is in the seo group with a stable id and an admin link", () => {
  assert.deepEqual(seoIssues(snap([fine("alpha")])), []);
  const xs = seoIssues(snap([item("project", "bare", { summary: "" })]));
  assert.ok(xs.length > 0);
  for (const x of xs) { assert.equal(x.group, "seo"); assert.ok(x.id.startsWith(`${x.code}:`)); assert.ok(x.href.startsWith("/admin")); assert.ok(x.what && x.why && x.fix); }
  assert.equal(new Set(xs.map((x) => x.id)).size, xs.length);
});

test("drafts, archived records and types still served from starter content are not checked", () => {
  const draft = item("project", "draft-only", null);
  assert.deepEqual(seoIssues(snap([draft])), []);
  assert.deepEqual(seoIssues(snap([item("project", "bare", { summary: "" })], { initialised: ["technology"] })), []);
});

test("description: missing, too short, too long (written or taken from page text); title too long counts the site name", () => {
  const xs = seoIssues(snap([
    item("project", "none", { seo_image: "share", technologies: ["t"] }),
    item("project", "short", { seo_description: "Too short.", seo_image: "share", technologies: ["t"] }),
    item("project", "long", { seo_description: "x".repeat(170), seo_image: "share", technologies: ["t"] }),
    item("project", "fallback", { summary: "y ".repeat(120), seo_image: "share", technologies: ["t"] }),
    fine("title", { seo_title: "A search title that is clearly much longer than what fits in a result" }),
  ]));
  assert.deepEqual(codes(xs), ["seo.description_long", "seo.description_long", "seo.description_missing", "seo.description_short", "seo.title_long"]);
  assert.ok(xs.every((x) => x.severity === "recommended" && x.visitorsAffected === false));
  assert.match(of(xs, "seo.description_long").find((x) => x.record?.slug === "fallback")!.what, /no search description/);
  assert.match(of(xs, "seo.title_long")[0].what, /site name/);
});

test("fixed pages use built-in text when empty, so an empty page_seo record is not a gap", () => {
  assert.deepEqual(seoIssues(snap([item("page_seo", "work", { seo_image: "share" })])), []);
});

test("duplicate titles and descriptions name the other record", () => {
  const a = fine("one", { seo_title: "Same title", seo_description: GOOD }), b = fine("two", { seo_title: "Same title", seo_description: GOOD });
  const xs = seoIssues(snap([a, b]));
  assert.deepEqual(codes(xs), ["seo.description_duplicate", "seo.description_duplicate", "seo.title_duplicate", "seo.title_duplicate"]);
  assert.ok(of(xs, "seo.title_duplicate").find((x) => x.record?.slug === "one")!.what.includes(b.title));
});

test("canonical: a dead target is 'attention'; own address and unknown (starter-backed) targets are fine; conflicts are reported", () => {
  const dead = seoIssues(snap([fine("a", { seo_canonical: "/work/gone" })]));
  assert.deepEqual(codes(dead), ["seo.canonical_missing"]);
  assert.equal(dead[0].severity, "attention"); assert.equal(dead[0].visitorsAffected, true);
  assert.deepEqual(seoIssues(snap([fine("a", { seo_canonical: "/work/a/" })])), []);
  assert.deepEqual(seoIssues(snap([fine("a", { seo_canonical: "/contact" })])), []);
  assert.deepEqual(seoIssues(snap([fine("a", { seo_canonical: "/technologies/starter" })], { initialised: ["project"] })), []);
  const hidden = seoIssues(snap([fine("a", { seo_canonical: "/work/b" }), fine("b", { seo_noindex: true })]));
  assert.deepEqual(codes(hidden), ["seo.canonical_conflict"]);
  const viaRedirect = seoIssues(snap([fine("a", { seo_canonical: "/work/b" }), fine("b")], { redirects: [redirect("/work/b", "/contact")] }));
  assert.ok(codes(viaRedirect).includes("seo.canonical_conflict"));
});

test("noindex is questioned only on featured or main pages, and only as a recommendation", () => {
  assert.deepEqual(seoIssues(snap([fine("quiet", { seo_noindex: true })])), []);
  const xs = seoIssues(snap([fine("star", { seo_noindex: true }), item("page_seo", "home", { seo_noindex: true, seo_image: "share" })].map((i) => (i.slug === "star" ? { ...i, featured: true } : i))));
  assert.deepEqual(codes(xs), ["seo.noindex_important", "seo.noindex_important"]);
  assert.ok(xs.every((x) => x.severity === "recommended"));
});

test("sharing image: a chosen private image is 'attention'; none anywhere is recommended; the page's own public picture or the site default is enough", () => {
  const priv = seoIssues(snap([fine("a", { seo_image: "secret" })], { media: [img("secret", "private")] }));
  assert.deepEqual(codes(priv), ["seo.image_not_public"]); assert.equal(priv[0].severity, "attention");
  assert.deepEqual(codes(seoIssues(snap([fine("a", { seo_image: undefined })]))), ["seo.image_missing"]);
  assert.deepEqual(seoIssues(snap([fine("a", { seo_image: undefined, media: ["share"] })])), []);
  assert.deepEqual(seoIssues(snap([fine("a", { seo_image: undefined }), item("setting", "site", { default_seo_image: "share" })])), []);
});

test("FAQ answers longer than a concise answer are recommended for shortening", () => {
  const xs = seoIssues(snap([item("faq", "q1", { answer: "word ".repeat(120) }), item("faq", "q2", { answer: "A short direct answer." })]));
  assert.deepEqual(codes(xs), ["seo.faq_long"]);
});

test("internal links: a project or technology with no relationship in either direction is reported", () => {
  const lonely = item("project", "lonely", { seo_description: GOOD, seo_image: "share" });
  assert.deepEqual(codes(seoIssues(snap([lonely]))), ["seo.no_inbound_links"]);
  const tech = item("technology", "tech-a", { summary: "s", seo_description: `${GOOD} t`, seo_image: "share", projects: ["lonely"] });
  assert.deepEqual(seoIssues(snap([lonely, tech])), []);
});

test("redirects: loop, chain, a redirect that hides a live page, a missing target; disabled redirects are ignored", () => {
  const xs = seoIssues(snap([fine("live")], { redirects: [
    redirect("/a", "/b"), redirect("/b", "/a"),                 // loop
    redirect("/old", "/older"), redirect("/older", "/contact"), // chain of two
    redirect("/work/live", "/contact"),                         // hides a live page
    redirect("/moved", "/work/nowhere"),                        // target is not a page
    redirect("/fine", "/contact"), redirect("/out", "https://enginious.ae/x"),
    redirect("/off", "/work/nowhere", false),
  ] }));
  assert.deepEqual(codes(xs), ["seo.redirect_chain", "seo.redirect_hides_page", "seo.redirect_loop", "seo.redirect_target_missing"]);
  assert.equal(of(xs, "seo.redirect_loop")[0].severity, "attention");
  assert.equal(of(xs, "seo.redirect_chain")[0].severity, "recommended");
  assert.equal(of(xs, "seo.redirect_hides_page")[0].record?.slug, "live");
  assert.equal(of(xs, "seo.redirect_target_missing")[0].href, "/admin/redirects");
});

test("incomplete sources give ONE 'unverified' issue per source and no guesses", () => {
  const bare = item("project", "bare", {});
  const noContent = seoIssues(snap([bare], { complete: { items: true, published: false, media: true, redirects: true, history: true, adoption: true }, redirects: [redirect("/x", "/work/nowhere")] }));
  assert.deepEqual(noContent.map((x) => [x.code, x.severity, x.visitorsAffected]), [["seo.unverified", "unverified", null]]);
  const noRedirects = seoIssues(snap([fine("a")], { complete: { items: true, published: true, media: true, redirects: false, history: true, adoption: true }, redirects: [redirect("/a", "/a")] }));
  assert.deepEqual(codes(noRedirects), ["seo.unverified"]);
  const noMedia = seoIssues(snap([fine("a", { seo_image: "missing" })], { complete: { items: true, published: true, media: false, redirects: true, history: true, adoption: true } }));
  assert.deepEqual(codes(noMedia), ["seo.unverified"]);
});

// ------------------------------------------------------------------------------------------------- regional
const region = (slug: string, d: Data) => item("region", slug, d);
const FULL = { email: "a@enginious.ae", phone: "+1", services_local: ["x"], projects: ["p"], short_answer: "What this office delivers." };
const seoFor = (slug: string) => item("page_seo", slug, { seo_title: `Enginious in ${slug}`, seo_description: GOOD });
const fullSet = () => [
  region("uae", { ...FULL, role_label: "Global headquarters", city: "Dubai, UAE", card_title: "Dubai", card_subtitle: "Global Headquarters" }),
  region("ksa", { ...FULL, role_label: "Saudi Arabia Branch", city: "Riyadh, Saudi Arabia" }),
  region("europe", { ...FULL, role_label: "European Branch", city: "Poznań, Poland", card_title: "Poznań, Poland" }),
  seoFor("uae"), seoFor("saudi-arabia"), seoFor("europe"),
];

test("complete regional records with the standard office names raise nothing (letter case is not a difference)", () => {
  assert.deepEqual(regionalIssues(snap(fullSet())), []);
});

test("an empty regional record lists each gap as a recommendation and never asks anyone to invent contact details", () => {
  const xs = regionalIssues(snap([region("europe", { role_label: "European Branch" }), ...fullSet().filter((i) => i.slug !== "europe" || i.type !== "region").filter((i) => i.slug !== "europe")]));
  assert.deepEqual(codes(xs), ["regional.email_missing", "regional.phone_missing", "regional.projects_missing", "regional.seo_description_missing", "regional.seo_title_missing", "regional.services_missing", "regional.short_answer_missing"]);
  assert.ok(xs.every((x) => x.group === "regional" && x.severity === "recommended" && x.record?.slug === "europe"));
  for (const code of ["regional.email_missing", "regional.phone_missing"]) {
    const x = xs.find((y) => y.code === code)!;
    assert.match(x.fix, /when it is confirmed/); assert.match(x.why, /general contact/);
    assert.doesNotMatch(`${x.what} ${x.why} ${x.fix}`, /error|invent|must/i);
  }
  assert.match(xs.find((x) => x.code === "regional.services_missing")!.fix, /confirmed/);
});

test("office naming that differs from the standard is reported per field with the standard wording", () => {
  const set = fullSet().map((i) => (i.type === "region" && i.slug === "ksa" ? region("ksa", { ...FULL, role_label: "Branch", city: "Riyadh, KSA", card_title: "Saudi", card_subtitle: "KSA Branch" }) : i));
  const xs = regionalIssues(snap(set));
  assert.deepEqual(codes(xs), ["regional.naming", "regional.naming", "regional.naming", "regional.naming"]);
  assert.match(xs.find((x) => x.id.endsWith(":role_label"))!.what, /Saudi Arabia Branch/);
  assert.match(xs.find((x) => x.id.endsWith(":city"))!.fix, /Riyadh, Saudi Arabia/);
  const poznan = regionalIssues(snap(fullSet().map((i) => (i.type === "region" && i.slug === "europe" ? region("europe", { ...FULL, role_label: "European Branch", card_title: "Poznan" }) : i))));
  assert.deepEqual(codes(poznan), ["regional.naming"]);
});

test("a missing record, a draft-only record and an incomplete read are told apart; translations report nothing yet", () => {
  const missing = regionalIssues(snap(fullSet().filter((i) => !(i.type === "region" && i.slug === "ksa"))));
  assert.deepEqual(missing.map((x) => [x.code, x.record]), [["regional.record_missing", null]]);
  const draftOnly = regionalIssues(snap(fullSet().map((i) => (i.type === "region" && i.slug === "uae" ? { ...item("region", "uae", null), draft: { role_label: "Global Headquarters", ...FULL, email: "" } } : i))));
  assert.deepEqual(draftOnly.map((x) => [x.code, x.scope]), [["regional.email_missing", "draft"]]);
  const partial = regionalIssues(snap(fullSet(), { complete: { items: false, published: true, media: true, redirects: true, history: true, adoption: true } }));
  assert.deepEqual(partial.map((x) => [x.code, x.severity]), [["regional.unverified", "unverified"]]);
  assert.ok(!regionalIssues(snap(fullSet())).some((x) => /translat/i.test(x.code)));
});
