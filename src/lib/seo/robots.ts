// Builds the robots.txt rules. Pure (no server-only imports) so both states are unit tested: see robots.test.ts.
// Whether anything may be crawled at all is NOT decided here: the caller passes the result of indexingAllowed() (lib/seo/indexing.ts).
// While that is false the output is exactly "User-agent: * / Disallow: /" and the two AI choices have no effect.
import type { MetadataRoute } from "next";
import { EXCLUDED_PREFIXES } from "./indexing.ts";

/**
 * Three separate choices once indexing is enabled:
 *   (a) classic search crawlers (Googlebot, Bingbot and every crawler not named below): the "*" group. Allowed by enabling indexing.
 *       Microsoft Copilot answers from the Bing index, so it is covered by (a); it has no separate token that we could verify.
 *   (b) AI SEARCH and answer engines, and the fetchers that run when a person asks an assistant about a page: AI_SEARCH_AGENTS.
 *   (c) crawlers that collect text to TRAIN models: AI_TRAINING_AGENTS.
 * (b) and (c) are Site settings in the CMS (default: allow AI search, disallow training).
 *
 * User-agent tokens, checked 16 December 2026 (robots.txt tokens are matched case-insensitively, RFC 9309):
 *   OpenAI      OAI-SearchBot (ChatGPT search), ChatGPT-User (user-triggered; OpenAI says robots.txt rules "may not apply"), GPTBot (training).
 *               Source: "Overview of OpenAI Crawlers", developers.openai.com/api/docs/bots (read through search results; the page itself was unreachable from the build session).
 *   Anthropic   Claude-SearchBot (search), Claude-User (user-triggered), ClaudeBot (training).
 *               Source: support.claude.com/en/articles/8896518 (fetched directly).
 *   Perplexity  PerplexityBot (search index, not training), Perplexity-User (user-triggered; "generally ignores robots.txt rules").
 *               Source: docs.perplexity.ai/docs/resources/perplexity-crawlers (read through search results).
 *   Google      Google-Extended: a control token, not a crawler. Disallowing it opts out of Gemini model training AND of grounding in Google's
 *               non-Search AI products (the Gemini app). It does not affect Google Search, AI Overviews or ranking: those follow Googlebot, group (a).
 *               Source: developers.google.com/crawling/docs/google-extended (read through search results).
 *               Google announced a shared "__usage_ai-training" token for early 2027; not emitted until it is final.
 *   Meta        meta-externalagent (training and product indexing). Source: developers.facebook.com/documentation/sharing/webmasters/web-crawlers (read through search results).
 *   NOT verified against the vendor's own page (hosts unreachable; tokens taken from secondary lists, re-check before launch):
 *               CCBot (Common Crawl), Applebot-Extended (Apple, a control token like Google-Extended), Bytespider (ByteDance; widely reported to ignore robots.txt).
 * robots.txt is a request, not an access control: the user-triggered fetchers and some training crawlers may not follow it.
 */
export const AI_SEARCH_AGENTS = ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "Claude-SearchBot", "Claude-User"] as const;
export const AI_TRAINING_AGENTS = ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Applebot-Extended", "Bytespider", "meta-externalagent"] as const;

export interface RobotsInput {
  /** indexingAllowed(): false keeps everything disallowed, whatever the other values say. */
  indexing: boolean;
  /** The public production origin (for the sitemap line). */
  origin: string | null;
  aiSearch: boolean;
  aiTraining: boolean;
}

/** Paths no crawler should fetch even after launch: admin, API, internal checks, and the privacy notice (kept out of search on purpose). */
export const DISALLOWED_PATHS: string[] = [...EXCLUDED_PREFIXES, "/privacy"];

export function buildRobots({ indexing, origin, aiSearch, aiTraining }: RobotsInput): MetadataRoute.Robots {
  if (!indexing || !origin) return { rules: { userAgent: "*", disallow: "/" } };
  // A crawler follows only the most specific group that names it, so an allowed group must repeat the private paths.
  const open = { allow: "/", disallow: DISALLOWED_PATHS };
  const group = (agents: readonly string[], allowed: boolean) => (allowed ? { userAgent: [...agents], ...open } : { userAgent: [...agents], disallow: "/" });
  return {
    rules: [{ userAgent: "*", ...open }, group(AI_SEARCH_AGENTS, aiSearch), group(AI_TRAINING_AGENTS, aiTraining)],
    sitemap: `${origin}/sitemap.xml`,
  };
}
