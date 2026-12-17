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
 * User-agent tokens, re-checked 16 and 17 December 2026 (lists unchanged on the 17th; evidence table in docs/seo-crawlers.md;
 * robots.txt tokens are matched case-insensitively, RFC 9309). Three levels of evidence:
 *   [A] the vendor's own page was fetched and read in the build session
 *   [B] the vendor's own page was found and summarised by a web search, but could not be opened (host not reachable from the session)
 *   [C] no vendor page could be found or read: NOT verified
 *   Anthropic [A]   ClaudeBot (collects content that may be used for training), Claude-SearchBot (search index), Claude-User (fetch for a
 *                   person's question). support.claude.com/en/articles/8896518. The page also names Claude-Agent (Anthropic-hosted browser
 *                   acting for a user); it is not listed here because its robots.txt behaviour is described in another article that was not read.
 *   OpenAI [A, read 17 December 2026]  GPTBot (training), OAI-SearchBot (ChatGPT search), ChatGPT-User (user-triggered; robots.txt rules "may not apply").
 *                   developers.openai.com/api/docs/bots. OAI-AdsBot (ad landing-page checks) is neither search nor training: not listed.
 *   Perplexity [A, read 17 December 2026]  PerplexityBot (search index, not model training), Perplexity-User (user-triggered; "generally ignores robots.txt rules").
 *                   docs.perplexity.ai/docs/resources/perplexity-crawlers
 *   Google [B]      Google-Extended: a control token, not a crawler. Disallowing it limits Gemini model training AND grounding in Gemini Apps
 *                   and Vertex AI. It does not affect Google Search, AI Overviews or ranking: those follow Googlebot, group (a).
 *                   developers.google.com/crawling/docs/google-extended
 *   Meta [B]        meta-externalagent (training AI models and "improving products by indexing content directly").
 *                   developers.facebook.com/docs/sharing/webmasters/web-crawlers. meta-externalfetcher (user-triggered, may bypass robots.txt) is not listed.
 *   Apple [A, read 17 December 2026]  Applebot-Extended: a control token for generative-model training (it does not crawl); Applebot itself
 *                   (Siri, Spotlight, Safari) is group (a). Apple says Applebot's data may also train its models unless Applebot-Extended is disallowed.
 *                   support.apple.com/en-us/119829
 *   Amazon [B]      Amazonbot is deliberately NOT listed: one token serves both Amazon's answers and possible model training, so it cannot be
 *                   placed in one group. It follows group (a). developer.amazon.com/amazonbot
 *   Common Crawl [A, read 17 December 2026]  CCBot: commoncrawl.org/ccbot confirms the token and that `User-agent: CCBot / Disallow: /` stops
 *                   its crawl. The page describes an open crawl repository and does not itself say "training": that placement is our choice.
 *   [C]             Bytespider (ByteDance): no vendor page found. Both stay in AI_TRAINING_AGENTS_UNVERIFIED below (list unchanged). Kept because naming a token that
 *                   no crawler uses is harmless, and removing a correct one would silently allow it. Re-check before launch.
 * robots.txt is a request, not an access control: the user-triggered fetchers and some training crawlers may not follow it.
 */
export const AI_SEARCH_AGENTS = ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "Claude-SearchBot", "Claude-User"] as const;
/** Training tokens substantiated by the vendor's own documentation (levels A and B above). */
export const AI_TRAINING_AGENTS_DOCUMENTED = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "meta-externalagent"] as const;
/** Training tokens taken from secondary lists only (level C): not verified against a vendor page. */
export const AI_TRAINING_AGENTS_UNVERIFIED = ["CCBot", "Bytespider"] as const;
export const AI_TRAINING_AGENTS = [...AI_TRAINING_AGENTS_DOCUMENTED, ...AI_TRAINING_AGENTS_UNVERIFIED] as const;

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
