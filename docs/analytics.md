# Analytics (integration point and event map; NO provider is active)

Nothing is collected today. The site has a consent-gated loader and six events that are sent only after a visitor accepts analytics **and** a provider is configured. Neither has happened. Choosing a provider and switching it on is the owner's decision (team checklist OWN-05); it also needs the privacy notice to name the provider.

## How it behaves
- With no `NEXT_PUBLIC_ANALYTICS_SRC` set (today): no consent bar, no footer control, no script, and **no event is dispatched even if some script on the page defines the receiving function**. The provider must be configured in the build.
- With it set: the visitor sees "Accept analytics / No thanks". The script is added only after Accept, once per page (accepting again after a withdrawal does not add or register it a second time).
- An event is dispatched only when **all** hold at that moment: a provider is configured, consent is "granted", the event is on the map below, and the provider has defined `window.__enginiousTrack`. This is one function (`dispatchEvent` in `src/lib/consent.ts`), used by every event.
- An event that happens before the provider's script has finished loading (for example a project view on the first screen) waits in a short list (at most 20) and is handed over once when the script has loaded. **The list belongs to one period of consent:** it is emptied the moment the visitor turns analytics off (in this tab or another), when the script fails to load, and whenever any event sees that consent is not granted. Turning analytics on again starts with an empty list, so nothing from before a withdrawal is ever delivered later. The rules are one unit-tested object, `createTracker` in `src/lib/consent.ts`.
- **Analytics can never interrupt a visitor.** A provider that is missing, blocked, throws or returns a failing promise is ignored: adding to the brief, sending an enquiry and its confirmation behave exactly as without analytics, and nothing is sent twice.
- The CMS (`/admin`) never shows the choice and never loads analytics.

## Changing the choice later (withdrawal): exactly what it does
When a provider is configured and a choice has been made, the footer shows "Analytics: on (turn off)" or "Analytics: off (turn on)".
- **Stops at once:** this site's own dispatch, and any events still waiting for the provider to load are discarded for good. Consent is read on every event, so no mapped event is handed to the provider after "turn off", in the same page and on every later page.
- **Stops from the next full page load:** the provider's script is no longer requested or added.
- **Not stopped by this site:** a provider script that was already loaded stays in memory until the page is reloaded or closed, and may keep doing whatever it does by itself (for example its own page-view call). Cookies or storage the provider created are not removed. Nothing here promises a third-party shutdown: when a provider is chosen, its own opt-out mechanism must be wired in and tested before this page may say more (owner decision OWN-05).
- Turning it on again resumes dispatch and does not load or register the script twice.

## The event map (the only events; source: `EVENT_MAP` in `src/lib/consent.ts`)
| Event | Sent when | Properties (nothing else is ever sent) |
|---|---|---|
| `regional_cta` | "Start a project with ..." is pressed on a regional page | `region`: uae, ksa or europe |
| `project_view` | a published case study is opened | `project`: its public slug |
| `finder_completed` | the Experience Finder shows its results | `state`: matches, related or none; `results`: a count |
| `brief_add` | a technology is added to the brief | `technology`: its public slug |
| `brief_review` | the review step of the project brief is reached | `technologies`: a count; `with_project`: true or false |
| `enquiry_success` | **the server has confirmed the enquiry is stored**; once per enquiry | `form`: contact or project-brief; `region`; `technologies`: a count; `with_project`: true or false |

**Never sent:** names, emails, phone numbers, company, message or any free text, the visitor's Finder answers or dimensions, attachments, full addresses with query strings, enquiry reference numbers or submission ids. A property that is not on the map, or whose value is not of the allowed shape, is dropped before it reaches a provider (`eventPayload`, unit-tested in `src/lib/consent.test.ts`).

**`enquiry_success` means stored, not delivered.** It says nothing about whether the notification email reached staff; that is visible only in the CMS inbox.

## Turning it on later (owner decision; not done)
1. Choose a privacy-friendly provider. Name it in the privacy notice and have the notice approved.
2. Developer sets `NEXT_PUBLIC_ANALYTICS_SRC` (https script address) and, if the provider uses it, `NEXT_PUBLIC_ANALYTICS_DOMAIN`; the provider's script (the one at that address) defines `window.__enginiousTrack = (name, props) => ...` to receive the events. Without the variable the function is never called. Redeploy.
3. Verify on a preview: `bash scripts/test/consent-check.sh` logic by hand (nothing before Accept; nothing after No thanks; once after Accept).

## Enginious OS (future handoff; nothing is built)
Campaigns, lead management and growth reporting belong to Enginious OS. When it is ready to receive data, the handoff is the stored enquiry (already structured: office, technologies, reference project, brief answers) through an approved server-side integration, not these browser events. The events above are for understanding which pages are useful; they carry no identity and cannot be joined to a person.

**Verified locally (fixtures; a test adapter served from localhost stands in for a provider):** all six events through real browser interactions; nothing before a choice, after refusal, after withdrawal, or in a build with no provider even when a global function exists; no double registration on re-grant; exactly one `enquiry_success` after storage and none when storage fails; Add to brief still works with a throwing and with a rejecting provider (`scripts/test/phase6-checks.cjs`, `scripts/test/consent-check.sh`, `src/lib/consent.test.ts`). **Not verified:** any real provider, and any third-party shutdown on withdrawal. The production provider remains unset.
