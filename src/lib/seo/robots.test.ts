// Run: node --import ./scripts/test/alias-hooks.mjs --test src/lib/seo/robots.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_SEARCH_AGENTS, AI_TRAINING_AGENTS, AI_TRAINING_AGENTS_DOCUMENTED, AI_TRAINING_AGENTS_UNVERIFIED, buildRobots } from "./robots.ts";

const ORIGIN = "https://www.example-public.test";
const groups = (r: ReturnType<typeof buildRobots>) => (Array.isArray(r.rules) ? r.rules : [r.rules]);
const groupFor = (r: ReturnType<typeof buildRobots>, agent: string) => groups(r).find((g) => (Array.isArray(g.userAgent) ? g.userAgent.includes(agent) : g.userAgent === agent))!;

test("indexing off: exactly one rule that disallows everything, whatever the AI choices are", () => {
  for (const aiSearch of [true, false]) for (const aiTraining of [true, false]) {
    assert.deepEqual(buildRobots({ indexing: false, origin: ORIGIN, aiSearch, aiTraining }), { rules: { userAgent: "*", disallow: "/" } });
  }
});

test("indexing 'on' without a public origin stays closed", () => {
  assert.deepEqual(buildRobots({ indexing: true, origin: null, aiSearch: true, aiTraining: true }), { rules: { userAgent: "*", disallow: "/" } });
});

test("indexing on, defaults: classic and AI search allowed, training disallowed, private paths closed for every allowed group", () => {
  const r = buildRobots({ indexing: true, origin: ORIGIN, aiSearch: true, aiTraining: false });
  assert.equal(r.sitemap, `${ORIGIN}/sitemap.xml`);
  for (const agent of ["*", ...AI_SEARCH_AGENTS]) {
    const g = groupFor(r, agent);
    assert.equal(g.allow, "/", agent);
    for (const p of ["/admin", "/api", "/setup-check", "/privacy"]) assert.ok((g.disallow as string[]).includes(p), `${agent} ${p}`);
  }
  for (const agent of AI_TRAINING_AGENTS) { const g = groupFor(r, agent); assert.equal(g.disallow, "/", agent); assert.equal(g.allow, undefined, agent); }
});

test("the three choices are independent", () => {
  const a = buildRobots({ indexing: true, origin: ORIGIN, aiSearch: false, aiTraining: true });
  assert.equal(groupFor(a, "*").allow, "/");
  assert.equal(groupFor(a, "OAI-SearchBot").disallow, "/");
  assert.equal(groupFor(a, "GPTBot").allow, "/");
  assert.ok((groupFor(a, "GPTBot").disallow as string[]).includes("/admin"));
});

test("no agent is in both lists, and the lists hold the documented tokens", () => {
  assert.equal(AI_SEARCH_AGENTS.filter((x) => (AI_TRAINING_AGENTS as readonly string[]).includes(x)).length, 0);
  for (const t of ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "Claude-SearchBot", "Claude-User"]) assert.ok((AI_SEARCH_AGENTS as readonly string[]).includes(t), t);
  for (const t of ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Applebot-Extended", "Bytespider", "meta-externalagent"]) assert.ok((AI_TRAINING_AGENTS as readonly string[]).includes(t), t);
});

test("unverified training tokens are kept apart from the documented ones and both are emitted in the training group", () => {
  assert.deepEqual([...AI_TRAINING_AGENTS_UNVERIFIED], ["CCBot", "Bytespider"]);
  assert.equal(AI_TRAINING_AGENTS_DOCUMENTED.filter((x) => (AI_TRAINING_AGENTS_UNVERIFIED as readonly string[]).includes(x)).length, 0);
  assert.deepEqual([...AI_TRAINING_AGENTS], [...AI_TRAINING_AGENTS_DOCUMENTED, ...AI_TRAINING_AGENTS_UNVERIFIED]);
  const r = buildRobots({ indexing: true, origin: ORIGIN, aiSearch: true, aiTraining: false });
  assert.equal(groups(r).length, 3);
  assert.deepEqual(groupFor(r, "CCBot").userAgent, [...AI_TRAINING_AGENTS]);
});

// ---- the two CMS choices, through the real published-content assembly
import { assemble } from "../content/assemble.ts";
import type { PublishedRow } from "../content/types.ts";
const row = (type: string, slug: string, data: Record<string, unknown>): PublishedRow => ({ item_id: `id-${slug}`, type, locale: "en", slug, title: slug, data, sort_order: 0, featured: false, version: 1, published_at: "2026-01-01T00:00:00Z" } as unknown as PublishedRow);

test("Site settings: empty means AI search allowed and AI training disallowed; only an explicit choice changes either", () => {
  assert.deepEqual(assemble([], new Set(), []).settings.crawlers, { aiSearch: true, aiTraining: false });
  const set = (d: Record<string, unknown>) => assemble([row("setting", "site", d)], new Set(["setting"]) as never, []).settings.crawlers;
  assert.deepEqual(set({}), { aiSearch: true, aiTraining: false });
  assert.deepEqual(set({ crawl_ai_search: "disallow", crawl_ai_training: "allow" }), { aiSearch: false, aiTraining: true });
  assert.deepEqual(set({ crawl_ai_search: "nonsense", crawl_ai_training: "nonsense" }), { aiSearch: true, aiTraining: false });
});

test("short answers are carried per record and only when filled in", () => {
  const c = assemble([row("technology", "tri-helix", { short_answer: " A kinetic display. " }), row("technology", "empty", { short_answer: "  " }), row("region", "uae", { role_label: "x", short_answer: "Dubai delivers." })], new Set(["technology", "region"]) as never, []);
  assert.deepEqual(c.shortAnswers, { technology: { "tri-helix": " A kinetic display. " }, solution: {}, region: { uae: "Dubai delivers." } });
});
