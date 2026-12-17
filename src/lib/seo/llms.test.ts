import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLlmsTxt, listedAt, type LlmsContent } from "./llms";

const O = "https://www.example.org";
// Labelled fixture: not real content.
const fixture = (solutionsSeo?: { noindex?: boolean; canonical?: string }): LlmsContent => ({
  settings: { companyName: "FIXTURE Co", defaultSeo: { description: "FIXTURE description." } },
  pageSeo: { ...(solutionsSeo ? { solutions: solutionsSeo } : {}) },
  shortAnswers: { technology: {}, solution: {}, region: {} },
  solutions: [{ slug: "demo", title: "FIXTURE Demo service", summary: "FIXTURE summary." }, { slug: "second", title: "FIXTURE Second service", summary: "" }],
  technologies: [{ slug: "tri-helix", name: "FIXTURE Tri-Helix", summary: "s" }, { slug: "hidden-tech", name: "FIXTURE Hidden", summary: "s", seo: { noindex: true } }, { slug: "moved-tech", name: "FIXTURE Moved", summary: "s", seo: { canonical: "/technologies/tri-helix" } }],
  projects: [{ slug: "p1", title: "FIXTURE Project", summary: "s", location: "Dubai", year: 2025 }],
  articles: [],
} as unknown as LlmsContent);
const links = (txt: string) => [...txt.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);

test("visible Solutions: the page and its service anchors are listed", () => {
  const txt = buildLlmsTxt(fixture(), O);
  assert.ok(links(txt).includes(`${O}/solutions`));
  assert.deepEqual(links(txt).filter((l) => l.includes("#")), [`${O}/solutions#demo`, `${O}/solutions#second`]);
  assert.match(txt, /^## Services$/m);
});

test("Solutions hidden from search: no link to the page or into it anywhere in the response, and no empty heading", () => {
  const txt = buildLlmsTxt(fixture({ noindex: true }), O);
  assert.equal(txt.includes("/solutions"), false, txt);
  assert.equal(txt.includes("#demo"), false);
  assert.doesNotMatch(txt, /^## Services$/m);
  assert.ok(links(txt).includes(`${O}/technologies/tri-helix`), "other eligible links stay");
});

test("Solutions with a canonical pointing elsewhere: no anchors, and no fragment glued onto the other address", () => {
  const txt = buildLlmsTxt(fixture({ canonical: "/company" }), O);
  assert.equal(txt.includes("/solutions"), false, txt);
  assert.equal(txt.includes("#"), true, "the title line"); // only the Markdown headings contain '#'
  assert.deepEqual(links(txt).filter((l) => l.includes("#")), []);
  assert.doesNotMatch(txt, /^## Services$/m);
  const self = buildLlmsTxt(fixture({ canonical: "/solutions" }), O);
  assert.ok(links(self).includes(`${O}/solutions#demo`), "a canonical naming the page itself keeps the anchors");
});

test("every emitted link is on the given origin and obeys the listing rule; empty sections are omitted", () => {
  const txt = buildLlmsTxt(fixture(), O);
  for (const l of links(txt)) assert.ok(l === O || l.startsWith(O + "/"), l);
  assert.equal(txt.includes("hidden-tech"), false);
  assert.equal(txt.includes("moved-tech"), false);
  assert.doesNotMatch(txt, /^## Articles$/m);
  assert.doesNotMatch(txt, /^## [^\n]+\n\n/m, "no heading followed by nothing");
  assert.equal(listedAt({ noindex: true }, "/x"), false); assert.equal(listedAt({ canonical: "/y" }, "/x"), false); assert.equal(listedAt({ canonical: "/x" }, "/x"), true); assert.equal(listedAt(undefined, "/x"), true);
});
