# Search and AI crawlers: what the two CMS switches do (checked 17 December 2026)

**Nothing here is active.** While the site is closed, `robots.txt` says `Disallow: /` and these choices have no effect. After launch, two switches in CMS > Site settings > Search and AI crawlers apply. The owner decides both; the defaults are **AI search: allowed**, **AI training: not allowed**.

`robots.txt` is a request. It does not guarantee exclusion, inclusion, ranking or a citation in any AI answer, and several vendors say their user-triggered fetchers may not follow it. Private areas are protected by sign-in, not by robots rules.

## The three groups in robots.txt at launch
| Group | Who | Controlled by |
|---|---|---|
| Search | every crawler not named below, including Googlebot, Bingbot and Applebot | releasing indexing (owner, launch step) |
| AI search and answer engines; fetchers acting for a person's question | OAI-SearchBot, ChatGPT-User, PerplexityBot, Perplexity-User, Claude-SearchBot, Claude-User | switch "AI search and answer engines" |
| Model training | GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, meta-externalagent, CCBot, Bytespider | switch "AI model training crawlers" |

Each allowed group repeats the private paths (`/admin`, `/api`, `/setup-check`, `/privacy`), because a crawler follows only the most specific group that names it. Source of the lists: `src/lib/seo/robots.ts`.

## Evidence, by vendor
Evidence level: **A** = the vendor's own page was opened and read in the session. **B** = the vendor's page was found and summarised through web search, but its host could not be opened from the build environment. **C** = no vendor page found. Level A: Anthropic, and since 17 December 2026 OpenAI, Perplexity, Apple and Common Crawl (section below). Re-check the remaining B rows from an ordinary browser before launch (5 minutes).

| Vendor | Token | Purpose as the vendor describes it | Vendor's statement on robots.txt | Source | Level | In our lists |
|---|---|---|---|---|---|---|
| Google | Googlebot | Search index (also feeds AI Overviews) | obeys robots.txt when crawling automatically | developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers | B | search group |
| Google | Google-Extended | Control token for Gemini training and grounding outside Search; not a crawler; no effect on Search | honoured as a control token | developers.google.com/crawling/docs/google-extended | B | training |
| Google | Google-CloudVertexBot | Crawls requested by site owners building Vertex AI agents | own token | same as Googlebot | B | not listed (follows the search group) |
| Google | Google-Agent, Google-GeminiNotebook | User-triggered fetchers | user-triggered fetchers generally ignore robots.txt (not confirmed per token) | developers.google.com/crawling/docs/crawlers-fetchers/google-user-triggered-fetchers | B, uncertain | not listed |
| Microsoft | bingbot | Bing Search; also described as supporting Copilot | honours robots.txt | bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0 | B | search group |
| Microsoft | Copilot | No separate token documented | n/a | same | B | covered by the search group |
| OpenAI | GPTBot | Model training | disallow means not used for training | developers.openai.com/api/docs/bots | **A** (read 17 Dec 2026) | training |
| OpenAI | OAI-SearchBot | ChatGPT search index | opt-out honoured, about a day to take effect | same | **A** (read 17 Dec 2026) | AI search |
| OpenAI | ChatGPT-User | Fetch for a person's question | rules "may not apply" | same | **A** (read 17 Dec 2026) | AI search |
| OpenAI | OAI-AdsBot | Checks ad landing pages; not training | not captured | same | **A** (read 17 Dec 2026) | not listed |
| Anthropic | ClaudeBot | Collects content that may be used for training | honours robots.txt, supports Crawl-delay | support.claude.com/en/articles/8896518 | **A** | training |
| Anthropic | Claude-SearchBot | Search index | same commitment | same | **A** | AI search |
| Anthropic | Claude-User | Fetch for a person's question | same commitment | same | **A** | AI search |
| Anthropic | Claude-Agent | Anthropic-hosted browser acting for a user | mentioned only; behaviour described on another page that was not read | same | A (mention only) | not listed |
| Perplexity | PerplexityBot | Search index, not training | follows robots.txt | docs.perplexity.ai/docs/resources/perplexity-crawlers | **A** (read 17 Dec 2026) | AI search |
| Perplexity | Perplexity-User | Fetch for a person's question | "generally ignores" robots.txt | same | **A** (read 17 Dec 2026) | AI search |
| Meta | meta-externalagent | Training, or indexing content directly | rules apply | developers.facebook.com/docs/sharing/webmasters/web-crawlers | B (exact capitalisation not verified; matching ignores case) | training |
| Meta | meta-externalfetcher | User-triggered | may bypass robots.txt | same | B | not listed |
| Apple | Applebot | Search (Siri, Spotlight, Safari); its data may also train Apple models unless Applebot-Extended is disallowed | follows robots.txt | support.apple.com/en-us/119829 | **A** (read 17 Dec 2026) | search group |
| Apple | Applebot-Extended | Control token for training; not a crawler | disallow opts out of training | same | **A** (read 17 Dec 2026) | training |
| Amazon | Amazonbot | One token for answers and possible training | honours allow and disallow | developer.amazon.com/amazonbot | B | not listed on purpose (cannot be placed in one group); follows the search group |
| Amazon | Amzn-SearchBot, Amzn-User | Search experiences; user-triggered | search bot follows rules; user fetcher may not | same | B, new since the last check | not listed |
| Common Crawl | CCBot | Open web crawl repository (downstream training and search use is our inference, not stated on the page) | `Disallow` under `User-agent: CCBot` prevents the crawl | commoncrawl.org/ccbot | **A** (read 17 Dec 2026) | training |
| ByteDance | Bytespider | No vendor statement found | none found | none | C | training (kept: naming an unused token is harmless) |

## Direct review of four vendor pages, 17 December 2026 (correction pass)
The owner asked for these four references to be read directly. After the owner allowed the hosts for the build session, **all four were opened and read on 17 December 2026**. Their rows above are now level **A**. The token lists in `src/lib/seo/robots.ts` did not need to change, and no crawler policy was changed.

| Vendor | Page read (final address) | Token | Kind | What the page says |
|---|---|---|---|---|
| OpenAI | https://developers.openai.com/api/docs/bots | OAI-SearchBot | search | "is for search"; used to surface sites in ChatGPT search. A site opted out is not shown in search answers but can still appear as a navigational link. About 24 hours for a robots.txt change to take effect. |
| OpenAI | same | GPTBot | training | crawls content "that may be used in training" its models; disallowing it signals the content should not be used for training. If both bots are allowed, one crawl may serve both purposes. |
| OpenAI | same | ChatGPT-User | user-triggered | visits a page when a user asks; not automatic crawling; "robots.txt rules may not apply"; does not decide appearance in Search. |
| OpenAI | same | OAI-AdsBot | other | checks landing pages submitted as ads; not used for training. Not in our lists. |
| Perplexity | https://docs.perplexity.ai/docs/resources/perplexity-crawlers (the requested `/guides/bots` redirects here) | PerplexityBot | search | surfaces and links sites in Perplexity search results; "not used to crawl content for AI foundation models". |
| Perplexity | same | Perplexity-User | user-triggered | fetches a page for a user's question; not for crawling or training; "generally ignores robots.txt rules". |
| Apple | https://support.apple.com/en-us/119829 (page dated 4 September 2026) | Applebot | search | powers Spotlight, Siri and Safari search. **Its data may also be used to train Apple's generative models**, and to give context to AI answers (a `nosnippet` tag opts specific content out of those answers). |
| Apple | same | Applebot-Extended | training control | does not crawl; disallowing it opts the site's content out of training; pages can still appear in search. |
| Common Crawl | https://commoncrawl.org/ccbot (no date shown) | CCBot | open crawl repository | identifies as `CCBot/2.0`; `User-agent: CCBot` with `Disallow: /` prevents its crawl. The page does **not** itself describe training or search use: placing CCBot in the training group is our decision, based on how the open data set is commonly reused. |

**What follows for the owner's policy decision (OWN-04, LAUNCH.md S10); nothing was changed:**
- With the defaults (AI search allowed, training disallowed) Applebot stays in the general search group and Applebot-Extended is disallowed, which is the combination Apple documents for "search yes, training no".
- The two user-triggered fetchers we list (ChatGPT-User, Perplexity-User) are described by their vendors as possibly not following robots.txt. Listing them states a preference; it is not a control.
- Not independently accessed in either pass: Google, Microsoft, Meta, Amazon (level B) and ByteDance (level C).
- None of this guarantees inclusion, exclusion, ranking or citation in any search or AI product.

## Uncertain or upcoming (no action taken)
- Microsoft announced a usage-preference token for AI training in robots.txt, said to be honoured from February 2027 (search summary only). Review after launch.
- Google and Anthropic are both reported to be moving towards a shared "AI training preference" signal. Not adopted here until documented.
- Tokens that vendors document but we do not list are left to the general search group. Adding them is a small change in `src/lib/seo/robots.ts` plus its test; it is the owner's policy decision, not made in this phase.

## /llms.txt
A supplementary plain index for AI assistants, generated from the same published pages as the sitemap, only at launch and only while AI search is allowed. It is an emerging convention, not a standard; no engine has committed to reading it. There is no hand-written copy to maintain.
