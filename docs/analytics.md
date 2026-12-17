# Analytics (integration point and event map; NO provider is active)

Nothing is collected today. The site has a consent-gated loader and six events that are sent only after a visitor accepts analytics **and** a provider is configured. Neither has happened. Choosing a provider and switching it on is the owner's decision (team checklist OWN-05); it also needs the privacy notice to name the provider.

## How it behaves
- With no `NEXT_PUBLIC_ANALYTICS_SRC` set (today): no consent bar, no script, no event leaves the browser.
- With it set: the visitor sees "Accept analytics / No thanks". The script is added only after Accept. Declining, ignoring or later withdrawing loads and sends nothing: consent is read again on every event.
- The CMS (`/admin`) never shows the choice and never loads analytics.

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
2. Developer sets `NEXT_PUBLIC_ANALYTICS_SRC` (https script address) and, if the provider uses it, `NEXT_PUBLIC_ANALYTICS_DOMAIN`; the provider's snippet sets `window.__enginiousTrack = (name, props) => ...` to receive the events. Redeploy.
3. Verify on a preview: `bash scripts/test/consent-check.sh` logic by hand (nothing before Accept; nothing after No thanks; once after Accept).

## Enginious OS (future handoff; nothing is built)
Campaigns, lead management and growth reporting belong to Enginious OS. When it is ready to receive data, the handoff is the stored enquiry (already structured: office, technologies, reference project, brief answers) through an approved server-side integration, not these browser events. The events above are for understanding which pages are useful; they carry no identity and cannot be joined to a person.

**Verified locally:** the loader's consent behaviour (`scripts/test/consent-check.sh`) and the event allow-list (unit test). **Not verified:** any real provider.
