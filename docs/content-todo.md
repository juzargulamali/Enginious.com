# Content requiring confirmation (nothing here is assumed)

## CURRENT CHECKLIST, ALL SIX PHASES (the one list to work from)
**Status, 17 December 2026.** All six development phases and the final pre-launch pass (PR #22, `320b704`) are merged and on production; the website is under a feature and code freeze. All team content tasks below remain OPEN unless a row says otherwise; engineering completion does not complete any of them. **The site is not launched: indexing is off, the domain is unchanged, the Experience Finder and Inside the Build are off.** The Phase 5 database migration is applied (owner-reported 17 December 2026; not checked by the developer). One real enquiry from the Contact page was stored as version 2 with 12 selections, catalogue checked and the reference project Global Health Exhibition 2025 confirmed, with no brief answers, and was seen in the CMS (owner-reported; partial check). That does not show that the staff email arrived, that 13 to 40 technologies are stored, or that structured brief answers are stored: those stay open, with real phones, Safari, Firefox and a screen reader. The Experience Finder and Inside the Build stay off until the owner approves their content.

Everything below this section is history, kept for detail. Where an older section disagrees with this table, this table is right.

<!-- TEAM-CHECKLIST:START -->
_Generated from `docs/handover/tasks.json` on 21 December 2026. Edit that file and run `python3 scripts/handover/build_team_checklist.py`; do not edit this table by hand. Word version for staff: `docs/handover/Enginious-website-team-checklist.docx`._

One list for everyone. Each task says where to go in the CMS, what to enter, and how to know it is done. Priority: P1 is needed before launch, P2 should be done for launch, P3 can follow. Nothing on this list has been done on the live CMS by the developer. Marketing campaigns, lead management and growth reporting are handled in Enginious OS, not in the website CMS.

### Owner (Juzar) (17 tasks)

| ID | Pri. | Page or record | Where in the CMS (path and field) | Source material | Steps | Done when | Proof | Depends on | Status | Assignee | Due |
|---|---|---|---|---|---|---|---|---|---|---|---|
| OWN-01 | P1 | Offices: Dubai, Riyadh, Poznań | CMS > Regions and offices > each record > Contact card: Contact email, Contact phone, Address, City; Page: Role | Trade licence or registered office details; current letterhead | Open each of the three records. Confirm the role reads Global Headquarters / Saudi Arabia Branch / European Branch. Enter the public email and phone. Enter a street address only if it may be published. Save and publish. | Contact page, regional pages, map list and footer show the same city, role and contacts for each office. Content health > Regional shows no naming or contact issue. | Screenshot of Content health > Regional with zero issues | None | Open |  |  |
| OWN-02 | P1 | Public domain | Decision only (no CMS field). Recorded in LAUNCH.md step D1 | Current registrar and DNS account for enginious.ae | Decide the one public address: www.enginious.ae or enginious.ae (the other will redirect to it). Tell the developer. Do not change DNS yet. | One https address is written in LAUNCH.md as the approved origin. | Written confirmation | None | Open |  |  |
| OWN-03 | P1 | Old website address list and redirect sign-off | docs/url-migration/enginious-ae-url-map.csv (developer fills it) | docs/url-migration.md: 26 provisional rows (the ten supplied addresses, checked as live on the old site, and sixteen from the old sitemap). A crawl or Search Console export to confirm nothing is missing; the most visited pages; every download linked from outside. | Send the full export to the developer. Review each row of the register (docs/url-migration.md, section 'All 26 entries accounted for'): confirm or correct the destination, decide the ten rows marked 'owner decision', confirm the final host (see 'Host and domain normalisation'), and mark each row approved. The company profile PDF address is already served by the website (no redirect); only the approved FILE is still to be uploaded (CON-14). | Every old address in the export has a row with an approved destination or decision. Nothing is activated until launch step D6. | The export file | None | Open (26 provisional rows; source addresses checked as live; none approved or tested as a redirect; nothing activated). Engineering for one-hop redirects (S11) and the PDF address (S12) is implemented and tested locally; the hosted rehearsal is QA-07 |  |  |
| OWN-04 | P2 | AI crawler policy | CMS > Site settings > Search and AI crawlers: AI search and answer engines; AI model training crawlers | docs/seo-crawlers.md (what each switch does and does not do) | Read the one-page summary. Decide each switch separately. Defaults: AI search allowed, AI training not allowed. The switches have no effect until indexing is released. | Both switches set as decided and Site settings published. | Screenshot of the two switches | None | Open (defaults in place) |  |  |
| OWN-05 | P2 | Analytics | Decision only. If approved: Vercel environment variable NEXT_PUBLIC_ANALYTICS_SRC (developer) and the privacy notice | docs/analytics.md (event list, what is never collected) | Decide whether to use analytics at launch and which privacy-friendly provider. If yes, the privacy notice must name it before it is switched on. | Decision recorded. If yes: provider named in the privacy notice; consent choice appears; nothing loads before Accept. | Written decision | Privacy notice approved | Open (nothing is active) |  |  |
| OWN-06 | P1 | Content approvals | CMS > Clients > each record > Approvals (internal); Testimonials > Approval; People > Leadership message | Written client permissions; signed testimonial approvals; team consent | For each client: tick Permission to show the name publicly only with written permission; tick Logo use approved only if the logo may be shown. For each testimonial: tick Written permission confirmed. Publishing is blocked without these. | No published client or testimonial lacks its approval. Content health shows no approval issue. | Content health screenshot | CON-04, CON-05 | Open |  |  |
| OWN-07 | P2 | Experience Finder: switch on | CMS > Experience > Experience Finder > Show the Experience Finder | CMS > Experience > Finder preview and suitability (try at least ten answer combinations on published content) | After OPS-01 to OPS-03 are done, try realistic answers in the preview. If the results are right, tick the switch and publish the record. | /experience-finder opens on the site; results match the preview. | Screenshot of one result page | OPS-01, OPS-02, OPS-03, CON-08 | Open (off) |  |  |
| OWN-08 | P2 | Inside the Build: switch on | CMS > Site settings > Inside the Build > Show Inside the Build | The seven published stages | Read the seven stages on the preview. If approved, tick the switch and publish Site settings. | /inside-the-build opens; the homepage engineering section links to it. | Screenshot | CON-09, MED-06 | Open (off) |  |  |
| OWN-09 | P1 | Go-live | LAUNCH.md (stop/go table) | LAUNCH.md | Go through the stop/go table with the developer. Every Stop item must be cleared. Approve each high-impact step separately: domain, indexing release, sitemap submission. | Every row of the stop/go table is Go and signed. | Completed table | All P1 tasks | Open |  |  |
| OWN-10 | P3 | Arabic / RTL | Decision only (docs/i18n-plan.md) | docs/i18n-plan.md | Decide whether and when to commission Arabic. It is separate, approved work: translation, review by a native speaker, mirrored layouts, and language links between pages. | Decision recorded. | Written decision | Launch in English | Not started (by decision) |  |  |
| OWN-11 | P1 | Clients on the homepage ("Connected through experience") | CMS > Clients (administrator): Review and publish imported content. Before that: each client record > Approvals (internal) and Projects | Written client permissions (OWN-06, CON-04); the repaired working copies of the client records | The homepage still shows the built-in starter list of clients, not the client records in the CMS, because the Clients type has never been published. The starter list points at project addresses that have since changed, so only one name finds its project. Decide when the CMS records take over. Then: (1) on each client record tick the name permission only where written permission exists and check the linked projects; (2) an administrator presses Review and publish imported content, ticks the confirmation and publishes. From that moment the homepage shows ONLY published client records: a client without permission is not shown at all. Do not bulk-approve permissions to make names appear. | On the homepage, selecting a published client shows its published projects with location and year, and each link opens the case study. A client with no published project shows its name and the neutral line only. No name appears without recorded permission. | Homepage screenshots of three selected clients; the read-only check in docs/cms-setup.md section 17 run before and after | OWN-06, CON-04 | Open. Delegated to the team by the owner on 17 December 2026; not yet confirmed complete. Permission, attribution and publishing rules unchanged |  |  |
| OWN-E04-1 | P1 | Enhancement 04 (CMS publishing and team workflows): code approval | GitHub: the single draft pull request for branch claude/cms-workflow-04 | The pull request evidence table (17 findings), the evidence ZIP and the review by the independent reviewer | Read the pull request. Decide only whether the CODE may be merged. Merging deploys the application only; the new Start with selected clients action stays switched off on the hosted site until the database step below is separately approved. Hosted checks listed as pending are not done. | You have recorded a decision on the code only. Nothing hosted has changed. |  | None | Open |  |  |
| OWN-E04-2 | P1 | Enhancement 04: hosted database step (separate approval) | Hosted SQL editor: supabase/preflight/client_activation_preflight.sql, then supabase/migrations/20261221000000_client_activation.sql, then the preflight again | docs/cms-setup.md section 19 (release order, backup, verification, rollback) | Only after the code is merged: take a backup, run the read-only preflight and keep the output, apply the migration once, run the preflight again and compare. Rollback before activation is supplied; after activation nothing returns the starter list. | The second preflight shows the new functions installed and identical totals. The Start with selected clients button is enabled for administrators. |  | None | Open |  |  |
| OWN-E04-3 | P1 | Enhancement 04: client showcase activation (separate decision) | CMS > Clients (administrator): tick the clients, Start with selected clients | Written client permissions (OWN-06, CON-04) | Decide which clients may be named. Record the name permission on only those records, tick them, press Start with selected clients, review the panel, confirm. Every other draft stays private and can be published later one by one. | Only the chosen clients are live on the homepage; no other client name appears. |  | None | Open |  |  |
| OWN-E05-1 | P1 | Homepage company figures (values and approval) | Site settings > Homepage company figures | Approved company records | Provide two to four figures (label, number or year, optional + sign, short note). An administrator ticks Approved on each, then publishes Site settings. Keep source, approver and review date in the restricted approval log; use only a log reference in the evidence list. | The homepage shows the approved figures, or no row if fewer than two are approved. |  | Enhancement 05 merged | Open |  |  |
| OWN-E05-2 | P1 | Privacy notice and retention wording | Site settings > Legal | Owner-approved wording | Supply the notice and retention wording and approve the exact text. Editing it later clears the approval. | /privacy shows approved wording, or stays Provisional. |  | Enhancement 05 merged | Open |  |  |
| OWN-E05-3 | P2 | Fourth stored enquiry type for experience centres (decision) | Decision only | Contact form | Decide whether enquiries need a separate Experience centre value. It needs a database migration with a rollback. | Decision recorded. |  | None | Open |  |  |

### Content and marketing (19 tasks)

| ID | Pri. | Page or record | Where in the CMS (path and field) | Source material | Steps | Done when | Proof | Depends on | Status | Assignee | Due |
|---|---|---|---|---|---|---|---|---|---|---|---|
| CON-01 | P1 | Every published technology | CMS > Technologies > record > Basics: Short answer: what it is; Search and sharing: Search title, Search description | Approved product sheets; the company profile | Write one or two plain sentences that say what it is, what it does for a visitor and where it is used. No superlatives, no figures that are not confirmed. Search title up to 60 characters; description 50 to 160. | Content health > Search shows no missing or over-long title or description for the record. | Content health screenshot | None | Open |  |  |
| CON-02 | P1 | Every published project | CMS > Projects > record > Basics: Summary, Location, Country, Year, Industry; Results and impact (only verified figures with a source) | Project close-out notes, client-approved wording | Check the facts line by line. Leave a field empty when it is not confirmed. A figure needs its source recorded. | Each project shows a location, year and summary; no unverified figure is published. | Spot-check list signed by the project lead | OWN-06 for client names | Open |  |  |
| CON-03 | P1 | UAE, Saudi Arabia, Europe pages | CMS > Regions and offices > record > Page: Page headline, Introduction, Short answer: what this office delivers; Services and work: Services delivered locally from this office, Services supported by the Dubai team, featured projects, technologies | Office leads; delivered projects in each market | Write what this office actually does. Tick a service as local only if it is delivered by people in that office; otherwise as supported by Dubai. Choose published projects delivered in that market. Do not describe a project location as an office. | Each regional page shows its own introduction, services, projects and enquiry button; empty blocks do not appear. Content health > Regional has no open item. | Three page screenshots | OWN-01 | Open |  |  |
| CON-04 | P1 | Clients | CMS > Clients > record > Public wording: Relationship (public), Approved attribution wording, Agency or partner credit; Logo | Contracts and written permissions | Record how each client may be named (direct, through an agency, or not at all). Enter the exact approved wording. | Every published client has approved wording; none is published without permission. | Permission register (kept privately, not in the CMS notes) | None | Open |  |  |
| CON-05 | P2 | Testimonials | CMS > Testimonials > record > Quote; Approval: Written permission confirmed | Signed or emailed approval from the person quoted | Enter the exact approved quote, the person's name, role and organisation. Tick the approval only with the written permission in hand. | Only approved testimonials are published. Fictional samples cannot be published. | Approval email filed privately | None | Open |  |  |
| CON-06 | P2 | Industries and tags | CMS > Site settings > Industries; Technologies > record > Industries served, tags; Projects > record > Industry | Sales team's view of where each technology is sold | Map each technology and project to the industries it genuinely serves. Remove guesses. | Work and Technologies filters return sensible results for each industry. | Filter screenshots | None | Open |  |  |
| CON-07 | P2 | Questions and answers | CMS > FAQs > record > Question, Answer; Where it appears | Questions the sales and project teams are really asked | Write real questions with direct answers of up to about 90 words. Assign each to the page where it belongs (a technology, Solutions, Contact, a region). | Each answer is visible on its page; Content health shows no over-long answer. | Page screenshots | None | Open |  |  |
| CON-08 | P2 | Experience Finder wording | CMS > Experience > Experience Finder > the three question groups; Question: space (Small means, Medium means, Large means, Note under the space question) | OPS-03 for the space ranges | Review the answer labels for the three questions. Rename, hide or add. Enter the confirmed space wording. | The preview shows the approved wording. | Preview screenshot | OPS-03 | Open |  |  |
| CON-09 | P2 | Inside the Build: seven stages | CMS > Experience > Inside the Build stages > record > heading, summary, points, supporting facts (each ticked confirmed), linked projects and technologies | Workshop and delivery leads | Write each stage in plain words. Add only confirmed facts. Link published projects and technologies. | Seven stages published; no unconfirmed fact; each has at least one real photograph (MED-06). | Preview screenshot | MED-06 | Open |  |  |
| CON-10 | P2 | Fixed pages: search wording and navigation labels | CMS > Page search settings > each of the 13 pages > Search title, Search description, Sharing image; Site settings > Default search and sharing | Approved company description | Give each fixed page its own title and description. Choose a default sharing image in Site settings. | Content health > Search shows no duplicate or missing title or description. | Content health screenshot | MED-05 for the sharing image | Open |  |  |
| CON-11 | P2 | Privacy notice | CMS > Site settings > Legal | Legal review; docs/privacy-retention.md | Have the notice reviewed, decide retention, set the status to Approved. | The notice is approved and names any analytics provider in use. | Reviewer's confirmation | OWN-05 | Open |  |  |
| CON-12 | P3 | Aldar Wilds: year | CMS > Projects > Aldar Wilds > Basics: Year | Project file | Check the delivery year against the project file and correct the record if needed. | The year on the page matches the project file. | Note of the source checked | None | Verify (reported earlier by the owner; current hosted state not known to the build) |  |  |
| CON-13 | P1 | Company page: How Enginious works (process steps) | CMS > Company story, mission, vision and process > Creative, content, software, hardware and delivery: connected. > Steps | Owner decision, 17 December 2026: seven stages ending with Support; the owner removes the duplicate personally | The list holds two entries headed Support, one with a shorter description and one with a fuller description. The page shows the list exactly as entered, so both appear until one is removed. Remove the SHORTER entry and keep the fuller description, then save and publish. Do not merge or rewrite the other stages. | The Steps list has seven entries and one Support entry, with the fuller description. The Company page shows seven stages in one row on a desktop screen, numbered 01 to 07, ending with Support. | Company page screenshot | None | Done, owner-reported 17 December 2026 (the owner removed the duplicate entry; not independently verified) |  |  |
| CON-14 | P1 | Company profile PDF | CMS > Media > Upload (Kind: Document, Status: Real, Visibility: Public); then CMS > Site settings > Company profile (PDF) > Choose; Save and publish. Steps: docs/cms-setup.md section 18 | The approved final company profile PDF (the owner decides keep, replace or retire in OWN-03) | Upload the approved PDF in Media as a public Document. In Site settings choose it under Company profile (PDF) and publish. Open /company-profile.pdf and /wp-content/uploads/2023/12/Company-profile_web.pdf: both must show the new file; the footer link 'Company profile (PDF)' must appear. To replace later, repeat with the new file; nothing is redeployed. | Both addresses show the approved file; the footer link is present; no private or draft file is used. | Screenshot of both addresses open in the browser | OWN-03 (decision on the PDF) | Open (the addresses and the replacement flow are built and tested locally with labelled test files; no real profile has been uploaded by the developer) |  |  |
| CON-15 | P1 | Client logos: check how each one is fitted (new Logo display panel) | CMS > Clients > each record with a logo > Logo > Logo display (below Logo and Logo for dark backgrounds) | The client's real logo files: transparent PNG preferred, transparent WebP supported, JPEG only where transparency is not needed (SVG is NOT accepted: export it as PNG); at least 600 px on the longer side; a light version for dark backgrounds if the logo is dark. Approval to show the logo stays in Approvals (internal) and is not changed by this task. | Upload the standard logo (PNG, WebP or JPEG) (and a light or white version in Logo for dark backgrounds if the standard one is dark). Open Logo display. Look at the live preview at Desktop, Tablet and Mobile, in Normal, Hover and Selected. Leave everything on Automatic if it looks right. If it looks small, move Logo size; if the picture has a big empty border, leave Ignore excess transparent space on Automatic; use Background only if the logo is hard to see (White or Light grey show the standard logo). Open Advanced adjustments only for alignment, padding, format or separate settings for the dark logo. If the panel says the logo has a large empty border (it then enables Save draft or Save and update live page by itself), press that button: saving stores the measured artwork area so the website can ignore the empty border. Then publish. Open the homepage client showcase and look at the client, at desktop and on a phone. If the panel warns that a logo may appear too small to recognise (very tall and thin or very flat files), consider asking the client for an approved alternative with a more suitable layout; the warning never stops publishing. | Each client with a logo looks similar in size to its neighbours, is not cut off or squashed, stays readable in the selected state and on a phone, and the preview matched the website. No logo is shown for a client without logo approval. | Screenshot of the Logo display preview and of the showcase for two or three different clients | CON-04, OWN-06 | Open (new, post-freeze Enhancement 01; the editor, preview and website are built and tested locally with generic fixtures only; no real logo has been uploaded by the developer) |  |  |
| CON-E04-1 | P2 | Staff guide for the new publishing workflow | docs/staff-guide-cms-publishing.md | The guide (Part A is today, Part B only after the release is live) | Read Part A now. Read Part B after the owner confirms the release is live. Try the readiness filters, Save draft & next and the redirect batch check on a few records. | You can say how to start a section with a few clients and how to retry failed records. |  | None | Open |  |  |
| CON-E05-1 | P1 | Solutions: one record per offer | Solutions | Current Solutions records | Split any record titled with both Experience Centre and Permanent Installations into two records. Set Commercial offering to Events, Experience centre and Permanent installation on one record each. Publish. Content health shows no offering warnings afterwards. | The Solutions page shows three distinct offers and no repeated supporting service. |  | Enhancement 05 merged | Open |  |  |
| CON-E05-2 | P2 | Regional pages: remove typed counts | Regions and offices > At a glance (UAE, Saudi Arabia, Europe) | Current regional records | Remove any typed project counts or location counts from the At a glance rows and the story text. Check Arab Health or DWTC resolves to Dubai and COP30 to Brazil on the map. | No regional page prints a count of projects or locations. |  | Enhancement 05 merged | Open |  |  |
| CON-E05-3 | P2 | Project cases: titles, years and credits | Projects | The 25 project records | Remove years repeated in titles where the year field exists; check credits and the three odd slugs (ifatifat, f1-f1) are reported to engineering, not changed. | Cards show place and year once. |  | Enhancement 05 merged | Open |  |  |

### Creative and media (9 tasks)

| ID | Pri. | Page or record | Where in the CMS (path and field) | Source material | Steps | Done when | Proof | Depends on | Status | Assignee | Due |
|---|---|---|---|---|---|---|---|---|---|---|---|
| MED-01 | P1 | Technologies (star and demonstration technologies first) | CMS > Technologies > record > Media: Media (first public picture is the card and page picture) | Real photographs of the technology in use | Upload 2 or more landscape photographs, 3:2, 2400 px wide or more (1800 minimum), JPEG or WebP, up to about 4 MB each. Write alt text that says what is in the picture. Mark each as real, set it public. | The card and the page show the photograph, not a drawing. Content health > Media shows no missing alt text. | Catalogue screenshot | Usage approval where a client is visible | Open |  |  |
| MED-02 | P2 | Showroom cut-outs | CMS > Technologies > record > Showroom: Showroom image (transparent background) | Photograph or render of the product alone | PNG or WebP with real transparency, about 1600 px on the long side, product filling the frame and standing on the bottom edge, under 1.5 MB. | The technology stands on the showroom floor without a rectangle behind it. | Showroom screenshot | None | Open |  |  |
| MED-03 | P1 | Project covers and galleries (featured projects and case studies first) | CMS > Projects > record > Video: Card cover / Video poster; Gallery: Photo gallery (with captions) | Project photography with usage rights | Cover: landscape 3:2, 2400 px wide or more, subject out of the bottom third. Gallery: 3 or more photographs with a caption each. | Work cards and case studies show real pictures; captions read correctly. | Work page screenshot | OWN-06 | Open |  |  |
| MED-04 | P1 | Four project covers reported earlier | CMS > Projects > IFAT 2026; Money 20/20 Middle East 2025; The Chronicles of Ahmed Al Maghribi; World Future Energy Summit 2026 > Video: Card cover / Video poster | Project photography | Open each of the four on the live Work page. If a cover is missing or wrong, upload one as in MED-03. | All four cards show a real cover. | Screenshot of the four cards | None | Verify (reported earlier by the owner; current hosted state not known to the build) |  |  |
| MED-05 | P2 | Showreel poster and default sharing image | CMS > Site settings > Video: showreel poster; Default search and sharing: Default sharing image | A frame from the showreel; a brand picture | Poster: 1920 × 1080, JPEG or WebP, under 500 kB. Sharing image: landscape, 1200 × 630 or larger, public. | The homepage shows the poster before the video; a shared link shows the chosen image (otherwise the built-in logo panel is used). | Screenshot | None | Open |  |  |
| MED-06 | P2 | Inside the Build: workshop stages | CMS > Experience > Inside the Build stages > record > Photographs and video; Before and after comparison | Workshop and installation photography | Landscape photographs, 2400 px wide or more, for each stage. At least one before/after pair with the same framing. Only real workshop pictures: drawings are labelled Illustration automatically. | Each stage has at least one real photograph with alt text. | Preview screenshot | Team consent where people are recognisable | Open |  |  |
| MED-07 | P2 | Regional pictures | CMS > Regions and offices > record > Page: Hero photograph, Regional photographs | Local photography from each market | Hero: 3:2 landscape, 1800 px wide or more. Use pictures taken in that market, not stock presented as local. | Each regional page opens on its own picture. | Three screenshots | None | Open (verify what is already uploaded) |  |  |
| MED-08 | P2 | Team portraits and consent | CMS > People > record > Profile: portrait; Media library: public / private setting | Signed consent from each person | Upload approved portraits. Keep anything without consent private. Check that confidential company-profile material is set private. | No portrait is public without consent; private files open only when signed in. | Consent list kept privately | None | Open |  |  |
| MED-09 | P2 | Company story photograph (optional, new) | CMS > Company story, mission, vision and process > Story > Story photograph | A real, approved wide photograph of the Enginious team or workshop (no stock, no generated people) | Purpose: shows the real team beside Our Story on /company. Subject: the team at work in the workshop or on an install, people clearly visible, no client confidential material. Format and size: landscape 3:2 (for example 2400 x 1600 px), JPEG or WebP, 1800 px wide or more. Crop: keep faces and the main activity in the middle two thirds (the page crops to 3:2; set the focal point in the media library). Upload it in Media, then choose it in Story photograph. Optional: add verified milestones to the Story record (a year or short phrase, then one sentence) to show the timeline. | With a photograph the story shows it beside the text on desktop and under it on phones; without one the story runs full width and nothing looks missing. Milestones appear only if entered. | Screenshot of /company at desktop and phone width |  | Open (new in post-freeze Enhancement 03; optional) |  |  |

### Operations and engineering (8 tasks)

| ID | Pri. | Page or record | Where in the CMS (path and field) | Source material | Steps | Done when | Proof | Depends on | Status | Assignee | Due |
|---|---|---|---|---|---|---|---|---|---|---|---|
| OPS-01 | P1 | Every published technology: suitability | CMS > Experience > Finder preview and suitability (or Technologies > record > Experience finder): Suitable kinds of project, Objectives it serves well, Kind of experience, Space sizes it suits | Engineering and delivery experience | Tick only what the team would stand behind. Leave empty when unsure: an empty mark is shown as not recorded, never as a match. | Readiness on the preview page passes; ten realistic answer sets give sensible results. | Preview screenshot | None | Open |  |  |
| OPS-02 | P1 | Minimum installation space | CMS > Technologies > record > Experience finder: Minimum width (metres), Minimum depth (metres), Minimum height (metres), Minimum space confirmed | Engineering drawings | Enter all three figures where they exist and tick Minimum space confirmed. Leave empty otherwise: the site then says Space confirmation required and shows no figure. | A technology with all three confirmed can show a confirmed fit; one without says confirmation is required. | Signed list of figures by engineering | None | Open |  |  |
| OPS-03 | P1 | Space size definitions | CMS > Experience > Experience Finder > Question: space: Small means, Medium means, Large means | Operations | Confirm or change the proposed boundaries: small up to 9 m², medium above 9 to 36 m², large above 36 m². These describe the choices to visitors; no rule reads them. | Operations has confirmed the wording in writing. | Written confirmation | None | Open (proposed defaults, not yet approved) |  |  |
| OPS-04 | P2 | Combinations and incompatibilities | CMS > Technologies > record > Experience finder: Works well with (curated combinations), Do not recommend together with | Delivered combinations; engineering constraints | Record pairs that have been delivered together or are known to work. Record real incompatibilities. | The preview never suggests an incompatible pair. | Preview screenshot | None | Open |  |  |
| OPS-05 | P2 | Availability and delivery markets | CMS > Technologies > record > Available in; Availability note | Stock and logistics | Tick a market only where the technology can actually be delivered. Add a short note where lead time matters. | Technology pages and the Finder show availability only where confirmed. | List signed by operations | None | Open |  |  |
| OPS-06 | P2 | Specifications and requirements | CMS > Technologies > record > Specifications and requirements | Engineering data sheets | Enter only confirmed specifications (power, weight, dimensions, installation needs). No estimates. | Every published figure has a source in engineering. | Data sheet reference | None | Open |  |  |
| OPS-07 | P2 | Project locations on the map | CMS > Projects > record > Location, Country; Site settings > Map: Extra map locations | Delivery records | Give every published project its real city and country. A city shows published projects only when project records exist for it. | The map list shows the right places; none is described as an office unless it is one. | Map screenshot | None | Open |  |  |
| OPS-08 | P3 | Interactive demonstrations | CMS > Technologies > record > Interactive demonstration: Hide the interactive demonstration | Preview review of Tri-Helix, Sliding Screen, Kinetic Wall & Ceiling | Check each conceptual demonstration against how the product really behaves. Hide any that misrepresents it. | Each visible demonstration is approved by engineering. | Written approval | None | Open |  |  |

### Quality assurance (real devices and hosted checks) (8 tasks)

| ID | Pri. | Page or record | Where in the CMS (path and field) | Source material | Steps | Done when | Proof | Depends on | Status | Assignee | Due |
|---|---|---|---|---|---|---|---|---|---|---|---|
| QA-01 | P1 | Hosted enquiry, end to end | Live site > Project brief; CMS > Enquiries | An approved test identity (not a customer). Only when the owner asks for it. | Choose a reference project and accept its suggested technologies, then add your own up to the limit of 12 personal selections, so the total is between 13 and 40 different technologies. Fill the brief answers. Choose the correct office. Send once. | The confirmation, the stored enquiry (version 2), the CMS inbox and the notification email all show the same technologies, the same reference project, the same brief answers and the right office. | Result table with counts only (no names, emails or message text) | Owner's go-ahead; notification email configured | Deferred by the owner. Done so far (owner-reported): one Contact enquiry stored as version 2 with 12 selections and seen in the CMS. NOT done: 13 to 40 technologies, structured brief answers, email receipt |  |  |
| QA-02 | P1 | iPhone, Safari | Live preview or site | A real iPhone | Home (video, menu), Technologies (filters, showroom), one technology page, Work (filters, one case study, gallery), a regional page, the map list, Contact (send nothing unless asked), Project brief steps, Back and Forward. Then set the phone's text size to the largest setting (iOS: Settings > Display > Text Size / Accessibility > Larger Text; Android: Settings > Display > Font size) and repeat Home, Contact, Company, a regional page and one technology page: nothing may run off the screen or be cut. | Nothing is clipped or covered by a sticky bar; every button responds; text is readable; Back returns to the same place. | Checklist with pass or the screen and step that failed | None | Open (only emulated Chromium has been checked: 1,584 page states at 100 to 200% text, no finding on the final build) |  |  |
| QA-03 | P1 | Android, Chrome | Live preview or site | A real Android phone | Same route list as QA-02, including the largest text size. | As QA-02. | Checklist | None | Open |  |  |
| QA-04 | P1 | Desktop Firefox and desktop Safari | Live preview or site | A desktop computer | Same route list as QA-02, plus keyboard only: Tab through the header, a technology page and the Contact form; check the focus outline is always visible. Zoom to 200%. | Everything is reachable by keyboard; nothing overlaps at 200%. | Checklist | None | Open |  |  |
| QA-05 | P2 | Each office receives its enquiries | CMS > Site settings > Enquiries (recipients per office) | Owner's go-ahead | One short enquiry per office from the Contact page, using the approved test identity. | Each arrives at the right recipients; the inbox shows the right office. | Result table, counts only | QA-01 | Deferred by the owner |  |  |
| QA-06 | P1 | Screen reader | Live preview or site | VoiceOver on an iPhone or Mac, or NVDA on Windows | With the screen reader on: Home, one technology page, Work and one case study, a regional page, the Contact form (trigger its errors, send nothing unless asked), the brief panel and the Project brief steps. | Headings read in order; every button, link and field has a spoken name; form errors are announced; the brief panel and menus can be opened, used and closed. | Checklist with pass or the screen and step that failed | None | Open (only automated rules in emulated Chromium have been run) |  |  |
| QA-07 | P1 | Hosted redirect and PDF rehearsal (S11, S12) | The rehearsal host from LAUNCH.md step D5, after the approved rows are loaded (D6) | The approved rows of docs/url-migration.md loaded in CMS > Redirects; the approved PDF uploaded (CON-14) | For every approved row request the old address with and without the trailing slash, on both hosts (www and bare) and on http and https, and record the number of redirects and the final address. Request both PDF addresses with a browser and with a download tool; note the file size and open it. Request the PDF address with a trailing slash. | Every approved old address reaches its final page in ONE redirect (two only where the host or http redirect is separate and documented); the PDF addresses return the approved file with no redirect; nothing unapproved redirects; no old address lands on the home page. | The table in docs/url-migration.md 'Tested result' column filled in, with dates | OWN-03, CON-14, LAUNCH.md D5 and D6 | Open (the local test passes: 180 of 180 cases; nothing has been run on a hosted host) |  |  |
| QA-08 | P2 | Client logo display on the hosted preview and on real devices | Hosted preview or production host: homepage client showcase; CMS > Clients > any record with a logo > Logo display | CON-15 finished for at least three clients with different logo shapes (wide, square or round, tall) | On the hosted preview, open the CMS editor and compare the live preview with the homepage for the same client at phone, tablet and desktop sizes. On a real iPhone (Safari) and Android phone (Chrome) swipe the client strip to the first and last client and select each: the highlighted client must not be cut off at the edge. Check Safari and Firefox on desktop. Try enlarged text and a narrow window. | The preview matches the website; nothing is cropped, overlapping or off screen; the selected highlight is complete at both ends of the strip. | Screenshots from each device and browser | CON-15 | Open (only emulated Chromium has been checked) |  |  |

### Worked example: CON-01 for one technology

- Task: write the short answer and search wording for the HoloFan Display.
- 1. Sign in to the CMS. Open Technologies and choose HoloFan Display.
- 2. In Basics, find 'Short answer: what it is'. Write one or two sentences in plain words: what it is, what a visitor sees, where it is used. Use only facts from the approved product sheet.
- 3. In Search and sharing, write a Search title of up to 60 characters and a Search description of 50 to 160 characters. They must not repeat another page's wording.
- 4. Press Save, then 'Save and update live page'.
- 5. Open Content health > Search. The record should no longer be listed.
- 6. Proof: a screenshot of Content health showing no open item for this record. Fill in the date and your name in the table.
- What not to do: no superlatives, no figures that engineering has not confirmed, no client names without permission.

<!-- TEAM-CHECKLIST:END -->

### Where the detail lives
- Launch steps, stop/go table and rollback: `LAUNCH.md`.
- Old-site address register: `docs/url-migration.md`. After launch: `docs/ai-visibility-worksheet.md`.
- Picture specifications per field: "Phase 4" below, "Asset specifications". How to enter content: `docs/content-entry-guide.md`.
- Per-technology and per-project picture lists: "Phase 4" below.

---
# HISTORY (superseded by the table above; kept for detail and for the record of decisions)

## Sources
- **Technical Proposal Q2 2026** was not attached: not reviewed.
- **https://www.enginious.ae** could not be opened from the build environment: not reviewed. Please send screenshots or a PDF export if its content/URLs should inform the migration inventory.
- The Company Profile is marked confidential; everything used from it needs your approval before launch.

## Approvals needed
- Client names/attribution for each project (empty "Client" lines were not named in the profile: Games of the Future, Chronicles of Ahmed Al Maghribi, Umrah & Ziyarah Forum, Hajj & Umrah Exhibition, Invest Qatar, Restatex).
- Client logos: none are used.
- Photography and video: **none** approved. The profile contains "click to watch" links that were not accessible; please supply the videos/photos per project.
- Team: names/roles were taken from the profile (23 people); consent, portraits (real photos), personal introductions, and optional work.
- Leadership: portraits, bios, responsibilities and personal messages for Juzar Gulamali (Founder & CEO) and Rafi Ullah (Co-founder & CTO). The messages on the page are DRAFTS.
- Technologies: specifications, real demo videos, equipment imagery, "how visitors interact", availability. Only Tri-Helix has a detail page; no specs are published.
- Europe/Poland: city, address, contacts, staff, stock, which services are local vs supported from Dubai, any Europe-delivered projects.
- Contacts: KSA contact (Lubna) and numbers come from the profile; confirm they are the right public routing. Poland has none.
- Outlined logo files (see docs/brand.md). **Post-freeze Enhancement 02 artwork: closed (19 December 2026).** The horizontal and symbol SVGs are converted from the supplied EPS files (outlined, exact); no white version is needed now; Champagne and Bronze stay unused. Optional: an official standalone symbol file from the brand team.

## Internal review notes (previously shown on public pages; now internal only)
- **Home:** the featured reel and stats are drawn from the profile: "16 activations across 9 booths" (Global Health Exhibition, Riyadh 2025) and "5 countries" (FIFA Arab Cup Roadshow 2025). Confirm both figures and the right to publish them. Project cards carry no photography yet; they are typographic cards.
- **Home map:** offices are Dubai (HQ), Riyadh (Saudi Arabia branch city per the profile's KSA contact), and Poznań, Poland (European Branch; city marker since the final QA pass, no street address). Project locations shown hollow: Jeddah, Madinah, Qatar, Oman, Bahrain; Belém (Brazil) is off-map and mentioned in text.
- **Home story evidence:** The Chronicles of Ahmed Al Maghribi (client not named in the profile), Tri-Helix description, Global Health Exhibition.
- **Technologies:** list drawn from the profile; specifications, demo videos and equipment imagery outstanding; forms are illustrations, not renders.
- **People:** names/roles unconfirmed (profile); no portraits; leadership responsibilities and personal messages not yet supplied (the earlier draft messages are not shown publicly).
- **Work:** all projects require client approval; blank client = not named in the profile.
- **Contact:** KSA contact (Lubna) and numbers from the profile; Poland has none (falls back to the general contact); attachments and email notification not yet live.
- **Europe:** no Europe-delivered project is listed; Poland city, address, staff, stock and local capabilities are unconfirmed and not claimed.

## Showreel revision notes (internal)
- Showreel `https://www.youtube.com/watch?v=OtAjMig32ZE` and second film `YYEiNgZXd3w` could NOT be opened from the build environment (YouTube is blocked): neither the footage nor its titles were reviewed. Confirm they are the intended, approved videos and that the embed is permitted.
- The second film is labelled generically ("Watch more from Enginious") until its content is confirmed.
- Embedded YouTube (privacy-enhanced domain) loads third-party player code after first paint when motion is acceptable; decide on a consent approach before enabling analytics.
- The People stage shows disciplines, not people; the two leaders appear by initials only. Leadership portraits/messages are still outstanding.
- `juzargulamali.com` (private repo) was read for interaction patterns only; none of its preview renders are used.

## Round 4 internal notes
- **Photography:** five photos were attached in chat (immersive installations, interactive technology, events and exhibitions, a male and a female portrait) but arrived as inline images only, not files, so they could not be saved. Send them as file attachments (or place them in `incoming/` and run `bash scripts/images/ingest-supplied.sh`). Their licence must be confirmed by the owner per image; the events photo shows other companies' branded booths (illustrative only, label stays).
- **Juzar's portrait** is the supplied photograph, used as supplied (cropped by focal point only).
- **Preview portraits** (when added) appear on two team cards by ROLE only, labelled "Preview", never with an employee's name.
- **Mission / Vision (DRAFT for approval):** Mission: "To help organisations captivate their audiences with experiential technology that is engineered, built and supported by one team." Vision: "To lead the way in innovative, immersive experiences: pioneering customisable technology for events, automation and robotics around the world." Source wording: Company Profile 2026 Q2.
- **Leadership responsibilities** are derived only from the role titles (draft). **Leadership messages** are not published until approved (`approved: false` in `src/content/leaders.ts`).
- **Project locations** are the 19 supplied by the owner. Related work is attached only where the profile records the place (Qatar for Doha, Oman for Muscat, Bahrain, Belém for Brazil are noted as such). Kuwait, Baku, Hannover, Vienna, Amsterdam, Miami, Barcelona, Paris, London, Las Vegas, Shanghai have no recorded work, so the panel says "Project details are being added." Bahrain, Kuwait, Brazil and Poland are country-level markers; Poland's office city is not shown.
- **Company page lifecycle** (seven steps) is an explanation of how the supplied services connect, not a claim about internal process or tooling.
- **Brief uploads** are not offered: storage, validation and failure handling are not built.

## Round 5 approvals needed
- Clients: confirm which names may be shown and whether each is a direct or agency relationship (all currently unconfirmed; no logos used).
- Testimonials: samples are fictional and unpublished (visible only with `?samples=1` off production). Supply real, approved quotes.
- CEO / CTO messages: drafts in `docs/leadership-drafts.md`, hidden until approved.
- Company Mission / Vision: drafts, to confirm.
- Contact: Poland has no supplied email/phone; enquiries fall back to the general contact. Brief file uploads are not built (needs storage and validation).
- Imagery: **no image generation capability is available in this environment, so no images were generated.** The slots (Contact scene, Events, Experience centres, Permanent installation, preview portraits) are ready in `src/content/images.ts` with focal point, alt and status; the designed CSS stages are fallbacks, not photographs. Supply or approve real/licensed images to fill them.

## Round 6
- Testimonials: samples are not shipped at all by production builds (`VERCEL_ENV=production` or `ALLOW_INDEXING=true`); with none published the section is omitted. Verified in both modes.
- Image slots and exact specs: `docs/asset-handoff.md`. Still no images generated.
- Spacing: Clients, Testimonials and People use a tighter section rhythm (about 140px between Clients and People at 1440 wide, 64px on phones), same with or without Testimonials.

## Milestone 2 (CMS) additions
- **Import the starter content as drafts** (each type's list page -> "Import starter content as drafts"), review it, then an administrator runs "Review and publish imported content" for that type. Until then the public site serves the built-in copy and nothing changes. The fictional sample testimonials and unapproved leadership messages are never imported.
- **Client relationships:** all 35 clients are "not confirmed" (names only). To say "direct client" or "delivered through an agency" you must confirm each and enter the approved wording; the CMS blocks publishing otherwise.
- **Testimonials:** none published. A testimonial can be published only with written permission ticked and cannot be a fictional sample. The Testimonials section stays hidden until one is published.
- **Leadership messages / bios / responsibilities:** private until written and approved; the approval tick is internal and never public.
- **Verified outcomes and confirmed specifications:** the CMS refuses to publish an outcome or specification not marked verified/confirmed. None are entered.
- **Poland:** city, address, email and phone are still empty; enquiries for Europe go to the general contact (or the recipients you set on the Europe region).
- **Notification recipients** per region (internal field on each Region) and the email provider are not set up.
- **Privacy notice** is provisional; retention period undecided (`docs/privacy-retention.md`).
- **Old-site URL list** needed for redirects (`docs/url-migration.md`).

## Regional pages (to confirm)
- Poznań address, local contact details and team
- Which services are delivered locally in Riyadh and Poznań (CMS: Region > services)
- Confirmed European projects
- Regional hero videos and fuller Saudi and Europe stories

## CMS corrections (October)
- Delete: administrators can delete any item (any status) from the list or the editor. Fixed pages (Site settings, page search settings, regions) cannot be deleted.
- Sort: "Recently added" and "Recently edited" both work; "Recently edited" was ignored on lists that default to display order.
- Technology categories: Site settings > Technology categories (add, rename, reorder, remove). Interactive Digital Games is built in. Move technologies into it from their own Category field.
- Videos: Google Drive file links play in the full player on the page; cards show the poster only (add a separate preview file for an automatic card preview).

## Site fixes (October, round 2)
- Showroom: the homepage showroom lists only the technologies marked ★ "In the homepage showroom" (Technologies list, then Apply order to live site), in the list's Display order; none marked = the built-in six. It shows at most seven at a time. The Technologies page showroom uses the showroom images and the same seven-at-a-time window.
- Map: projects are found by the Location text (a project in "Dubai, UAE" appears under Dubai). Add other places in Site settings > Extra map locations (name, country, latitude, longitude). A new UAE zoom separates Dubai and Abu Dhabi. Madinah was added.
- Drive videos: without a poster, the card uses Drive's own thumbnail when Google returns one. A poster uploaded in Media is more reliable.
- Showroom images must be PNG or WebP with a transparent background and Visibility set to Public.
- Technologies page showroom now uses the showroom animation, size and height offset, and the homepage interactions. Check it with the real product images (wide products may need Showroom size set below 100).
- Site settings shows a notice when the saved Technology categories lack a built-in one (for example Interactive Digital Games), with an "Add it" button. The Technologies list warns when a technology uses a category that is no longer in the list.

## Phase 1 (December): owner actions in the CMS
Nothing below was changed for you: no content was edited, reclassified or published by the Phase 1 work. The Dashboard card "Missing content and review" lists the affected records with links.
- **Etihad Airways client link.** The client record points at `f1-etihad`; the project's address is now `f1-f1-etihad-airways-abu-dhabi-grand-prix-2025`. If the project was renamed after it was published, the automatic redirect already keeps the link working. Otherwise: Clients > Etihad Airways > Related projects: remove the old entry, add the current project, save, then publish when the client set is approved. Consider shortening the project's slug (Projects > the project > Slug).
- **Clients are still starter data.** American Hospital, MWAN, Pure Storage and others show as plain names where their built-in project link does not match a published project. To repair: Clients > Import starter content as drafts, fix Related projects on each, confirm relationships and wording, then Review and publish. Do not bulk-publish before review.
- **Card covers (final QA).** A project or technology with a picture chosen under "Card cover / Video poster" now shows it on its card without a video. Nothing needs re-uploading or republishing. After the fix, cards still on the text panel are the ones the Dashboard lists as "no cover source" (4 at the QA review), or whose chosen image is private in Media.
- **Poznań office.** The map and site wording now say Poznań, Poland, European Branch. If the Europe region record in the CMS has its own card title or subtitle, check it says the same (the CMS value wins over the built-in one). Street address, email and phone are still not supplied and are not shown.
- **Stale links and categories on the Dashboard (34 clients, 20 technologies, 24 categories).** Do not fix these one by one yet and do not bulk-publish: see `docs/BACKLOG.md`, "Relationship integrity". To tell which category case applies, open one flagged technology and read the note under Category.
- **Aldar Wilds 2025 has Year 2020.** Projects > Aldar Wilds 2025 > Year. Decide which is right (the editor shows a warning; nothing is corrected automatically).
- **Sector spellings.** "Sport & Entertainment" and "Sport & entertainment" now share one Work filter. Projects > Sector: use one spelling (the box suggests existing ones).
- **Technology categories.** Technologies without a category (23 drafts at the audit) and the pending edit on Basketball Batak set to "Not set": open each > Category. "Interactive Games" sits under Interactive while "Interactive Digital Games" is empty (and therefore hidden publicly): move it if that is where it belongs.
- **Project media.** Dashboard lists, separately: projects with no cover source (the card shows the branded text panel), projects whose cover is an unverified YouTube/Drive thumbnail (choose Video > Video poster image), projects with no uploaded photos (Media > Project media) and projects with no full video.
- **Country-only Locations** (for example "Qatar", "Oman"): shown on the map as country level under Doha / Muscat. Add the city in Projects > Location if known.
- **Solutions content gap.** "Experience centres" and "Permanent installations" on the home page both open the one shared Solutions section. For separate targets, add a Solutions item with the slug `experience-centres` and/or `permanent-installations`; the cards pick them up automatically.


## Phase 2 (December): owner actions and decisions
Nothing on the hosted CMS was edited, repaired, published or migrated by the Phase 2 work.
- **Review the preview.** Sign in to the admin on the Vercel preview and open Content health. The numbers there are the real ones; the build session could not read the hosted database.
- **Approve (or decline) the two database migrations.** `docs/cms-setup.md` section 12: what they do, order, checks, rollback. Until then the safeguards run in the admin only and uploads stop at 15 MB.
- **Work through the repair queue** (Content health > Relationship integrity). Accept the exact proposals you agree with; decide the ambiguous ones by hand; publish each corrected record yourself. The Phase 1 notes about Etihad Airways and the starter clients are resolved here.
- **Technology categories.** Content health lists, separately: no category chosen, category no longer available, category only in a Site settings draft, live with an invalid category. Decide each.
- **Short answers.** Technologies, solutions and regions have an optional "Short answer" (two or three plain sentences). Supply approved wording; nothing was written for you.
- **Offices.** Wording now reads "Dubai, UAE — Global Headquarters", "Riyadh, Saudi Arabia — Saudi Arabia Branch", "Poznań, Poland — European Branch". Street addresses, local phone numbers and local delivery statements are still not supplied and are not shown. Region records in the CMS with their own card titles keep their CMS wording: check them.
- **Crawler policy at launch.** Decide before indexing is enabled: AI search and answer engines (default: allowed) and AI model training (default: not allowed). Site settings.
- **Not done on purpose.** Indexing, robots policy on the live site, the production domain, DNS, environment variables and paid services are unchanged.

### Phase 2 final correction pass: decisions and actions
- **Repair queue.** Review *Affecting visitors* first (the links in live technologies), then *Working copies only* (the draft clients). Accept, choose by hand or dismiss; then publish each corrected record yourself. Nothing was applied for you.
- **Technology categories.** Decide a category for each working copy that has none (the list filter *No category*), including Basketball Batak. "Interactive Digital Games" is published but holds no published technology, so it is hidden on the site: either move technologies into it (for example Interactive Games, if that is intended) or leave it.
- **Media marked real, possibly stock.** Check each note in Media; change the status only if it is stock.
- **Video dates.** Enter "Video date" on records whose video should carry structured data. Not entered for you.
- **Regional short answers.** Supply approved wording; they now show on the regional pages.
- **Crawler policy.** Confirm the two switches and open the vendor pages (table in `docs/cms-setup.md`) before indexing is enabled.

## Phase 3 (December): owner and website-team actions
Nothing on the hosted CMS was edited, published or migrated by the Phase 3 work. How to enter each item: `docs/content-entry-guide.md`.
- **Carried over (owner-reported as still open):** four projects without a cover; one project whose year disagrees with its title; client publishing and attribution approval (draft clients stay drafts until published one by one).
- **Done (owner-reported, 16 December 2026):** migration `20261218000000_phase3_link_fields.sql` applied and verified (`docs/cms-setup.md` section 14).
- **Tags.** Create the tag list on *Technology tags*, assign tags (bulk or per record), then publish Site settings. No tag was created for you.
- **Technology pages.** Add, where confirmed: how visitors interact, how it works, ideal applications, suitable for, customisation, specifications (each ticked Confirmed), requirements, markets. Nothing was written or estimated for you.
- **Projects.** Set Project type and check Region and Location ("City, Country") so the Work filters are right; add chapters, galleries and verified figures (with the internal evidence note) to flagship projects.
- **Solutions.** Set *Commercial offering* on the events record and the experience-centres record, and **create a separate Permanent installations record** (today one record covers both; until then that section shows a short built-in introduction using the homepage wording). Add who it is for, typical applications and FAQs.
- **Clients.** For each client: relationship kind, approved wording, the internal approval boxes (relationship, public display, logo), dark-background logo where supplied.
- **Testimonials.** Real, approved quotes only; link each to its project.
- **Regional pages.** Optional: highlighted technologies, industries, photographs, local team, FAQs. Local addresses, phone numbers and staff are still not supplied and are not shown.
- **FAQs.** Write once; choose the solutions, technologies and regional pages each should appear on.

### Phase 3 final correction pass: owner and website-team actions
Nothing on the hosted CMS was edited, published or migrated. No migration is needed for this pass.
- **Client permissions (owner).** For every client that should be public: confirm the permission, tick *Permission to show the name publicly* (and *Logo use approved* if a logo is used), then publish. Content health lists clients that are live without a recorded permission; they stay live until you decide.
- **Client names on projects (owner).** Content health lists published projects whose *Client (as shown)* text has no approved, published client record behind it, and projects with attribution wording without its approval. Confirm each, or clear the text.
- **Industries (owner decision; nothing was merged).** Recommended mappings to review in CMS > Industries: *Defense* → another spelling of **Defence & Aviation**; *Real Estate* → another spelling of **Real Estate & Development**. *Sport & Entertainment* and *Sports & Gaming*: decide whether these are one industry or two; if one, choose the public name and record the other as a spelling. Then publish Site settings.
- **Countries (website team).** For projects that Content health lists as having no clear country (for example a Location that is a venue or a region), choose Countries on the project. Check multi-country projects such as the FIFA Arab Cup Roadshow 2025: its Location is read as five countries; choose Countries explicitly if that is not exactly right.
- **Project type.** The Work page offers the Project type filter only when published projects carry at least two different types; set it on projects to bring the filter back.

### Phase 3 sign-off corrections: owner and website-team actions
Nothing on the hosted CMS was edited, published or migrated. No migration is needed.
- **Owner: test on the preview.** Global Health Exhibition 2025 (13 technologies) with Tri-Helix and DNA XS already selected: all thirteen appear, a removed suggestion stays removed, the total is accurate. Then a Riyadh project: Contact names the office, suggests Riyadh and lets you choose.
- **Website team: project Technologies.** Suggestions on Contact come from each project's Technologies field; review long lists so they name only what was actually delivered.
- **Owner decision (optional, later).** The enquiry table's technology column keeps its twelve-item rule; longer selections are stored in full alongside it and shown in the CMS and the email. A small migration could lift the rule if exports straight from the database are ever needed. Not required.

### Phase 3 complete (merged 16 December 2026, `13599ee`): team content checklist
The code is live on `main`. Nothing on the hosted CMS was edited, published or migrated by the build. What remains is content and approvals; how to enter each item is in `docs/content-entry-guide.md`.
- [ ] Client name and logo permissions recorded, then clients published (owner).
- [ ] Industry list started in CMS > Industries, recommended mappings reviewed, Site settings published (owner).
- [ ] Technology tags created and assigned; technology details filled where known (never invent specifications).
- [ ] Projects: Technologies lists accurate (they drive the Contact suggestions), Countries chosen where Content health asks, project type, industry and year set.
- [ ] Case-study chapters, galleries with captions, verified figures only with a source.
- [ ] Regional pages and the split of the experience-centres / permanent-installations record.
- [x] Phase 3 migration applied and verified by the owner (owner-reported, 16 December 2026).
- [ ] Before launch (owner with the developer): the four items in `docs/BACKLOG.md`, "Mandatory before launch".

## Phase 4 (December): consolidated team content checklist (visual assets)
**Status: Phase 4 is merged to `main` (`782bc6f`, 16 December 2026). Everything unticked below is still open and is content or owner work, not development.**
One list for the whole team. The site works without any of these: a missing picture shows a labelled line drawing or a branded panel, never a stand-in. Enter assets as described in `docs/content-entry-guide.md` section 10. **Nothing on the hosted CMS was changed by the Phase 4 build.**

**What the build session could and could not confirm.** The repository's starter content contains no technology or project photographs, so on a database that still serves starter content every row below is missing (confirmed locally). The hosted CMS could not be read from the build session, so what has already been uploaded there **needs owner verification**: open CMS > Content health > Media readiness, which lists exactly which published technologies and projects have no picture.

### Asset specifications
| Asset | CMS field | Dimensions | Aspect | Format | File size | Transparency | Responsibility |
|---|---|---|---|---|---|---|---|
| Technology photographs (in use) | Technology > Media > **Media** (first public one is the card and page picture) | 2400 px wide or more (1800 minimum) | 3:2 landscape | JPEG or WebP | up to about 4 MB each (the uploader states the current limit) | no | Marketing / photography; owner approves |
| Technology card cover (optional override) | Technology > Video > **Card cover / Video poster** | 1800 px wide or more | 4:3 or 3:2 | JPEG or WebP | under 2 MB | no | Marketing |
| Showroom cut-out | Technology > Showroom > **Showroom image (transparent background)** | about 1600 px on the long side, product filling the frame, standing on the bottom edge | free (portrait or square works best) | PNG or WebP with alpha | under 1.5 MB | **yes, required** | Design (cut-out from a real photograph or render of the real product) |
| Technology video (optional) | Technology > Video > **Main video** | 1080p | 16:9 | YouTube link or direct MP4 (H.264) | direct files: keep previews under about 8 MB | no | Marketing; muted preview plays on cards, full player on the page |
| Demonstration images (optional) | Technology > Interactive demonstration > **Demonstration images (optional)** | 1600 px wide | 16:9 | JPEG or WebP | under 1 MB | no | Design |
| Project cover | Project > Video > **Card cover / Video poster** | 2400 px wide or more | 3:2 landscape; keep the subject out of the bottom third | JPEG or WebP | up to about 4 MB | no | Marketing; client approval where the client is shown |
| Project gallery | Project > Gallery > **Photo gallery** (with captions) | 2400 px wide or more | any; landscape first | JPEG or WebP | up to about 4 MB each | no | Marketing; owner approves |
| Project video (optional) | Project > Video > **Main video** | 1080p | 16:9 | YouTube link or direct MP4 | as above | no | Marketing |
| Regional hero | Region > Page > **Hero photograph** | 1800 px wide or more | 3:2 landscape | JPEG or WebP | up to about 4 MB | no | Regional office lead |
| Regional photographs | Region > Page > **Regional photographs** | 1800 px wide or more | 3:2 | JPEG or WebP | up to about 4 MB each | no | Regional office lead |
| Showreel poster | Site settings > Video > showreel poster | 1920 × 1080 | 16:9 | JPEG or WebP | under 500 kB | no | Marketing |

### Technologies: needs owner verification on the hosted CMS (confirmed missing in the repository's starter content)
Priority: P1 = starred showroom and demonstration technologies first; P2 = remaining catalogue; P3 = later. Tick when the asset is uploaded, public and assigned.
| Technology | Priority | Photographs (Media, 2 or more) | Showroom cut-out | Video (optional) | Approved by owner |
|---|---|---|---|---|---|
| Tri-Helix | P1 | ☐ | ☐ | ☐ | ☐ |
| Arc Shift | P2 | ☐ | ☐ | ☐ | ☐ |
| Arc Revolve | P2 | ☐ | ☐ | ☐ | ☐ |
| DNA XS | P2 | ☐ | ☐ | ☐ | ☐ |
| TriAxis Display | P2 | ☐ | ☐ | ☐ | ☐ |
| Sliding Screen | P1 | ☐ | ☐ | ☐ | ☐ |
| Kinetic Wall & Ceiling | P1 | ☐ | ☐ | ☐ | ☐ |
| Touch & Throw | P2 | ☐ | ☐ | ☐ | ☐ |
| Circular Dial Interface | P2 | ☐ | ☐ | ☐ | ☐ |
| Transparent OLED | P2 | ☐ | ☐ | ☐ | ☐ |
| Interactive Wall | P2 | ☐ | ☐ | ☐ | ☐ |
| Interactive Games | P3 | ☐ | ☐ | ☐ | ☐ |
| Immersive Room & Tunnel | P1 | ☐ | ☐ | ☐ | ☐ |
| HoloFan Display | P2 | ☐ | ☐ | ☐ | ☐ |
| RFID Holotube | P3 | ☐ | ☐ | ☐ | ☐ |
| AR / VR Experiences | P3 | ☐ | ☐ | ☐ | ☐ |
| AI Photobooth | P2 | ☐ | ☐ | ☐ | ☐ |
| AI Assistant | P3 | ☐ | ☐ | ☐ | ☐ |
| AI Camera Tracking | P3 | ☐ | ☐ | ☐ | ☐ |
| Robotic Arm Experiences | P1 | ☐ | ☐ | ☐ | ☐ |

### Projects: needs owner verification on the hosted CMS
For each published project (26 in the starter content): a cover, three or more gallery photographs with captions, and an optional video. Start with the projects starred as featured (they fill the homepage "Selected work" row) and those marked as case studies (they open on a full-width picture). Content health names the projects that have none.
- [ ] Featured projects: cover + gallery (P1).
- [ ] Case studies: cover + gallery + verified figures with a source (P1).
- [ ] All other published projects: at least one photograph (P2).

### Regional pages and homepage
- [ ] Hero photograph for each of UAE, Saudi Arabia and Europe (P2; needs owner verification whether already supplied).
- [ ] Showreel poster and file or YouTube id confirmed (needs owner verification).

### Added by the final correction pass (same checklist; nothing here was changed on the hosted CMS)
- [ ] **Narrow portrait photographs** (seen on the hosted catalogue's first row): they are now shown whole and centred instead of cropped, but a landscape 3:2 photograph still fills a card best. Replace when a landscape picture exists (Technology > Media, first public picture).
- [ ] **Technologies with no picture** now show a drawing chosen from the name and category. Check the catalogue once on the preview: if a drawing does not suit a technology, the fix is a real photograph or cut-out, not a different drawing.
- [ ] **Transparent cut-outs:** PNG or WebP with real transparency, product filling most of the frame, at least 1600 px on the long side (Technology > Showroom > Showroom image). A cut-out on a white or black rectangle is treated as a photograph.
- [ ] **Animated pictures** (animated WebP) play in cards as uploaded; keep them short and under the upload limit, or use the video preview fields instead.
- [ ] **Map:** a city shows "published projects" only when individual project records exist for it. If a delivery location should show its work, publish those projects with the correct location and country; nothing is inferred.
- [ ] **Regional pages:** the offices strip uses each region record's card title and role. Confirm the three roles read correctly (Global Headquarters; Saudi Arabia Branch; European Branch).

### Owner decisions
- [ ] Review the three conceptual demonstrations (Tri-Helix, Sliding Screen, Kinetic Wall & Ceiling) on the preview and decide whether each stays switched on (Technology > Interactive demonstration > Hide the interactive demonstration).
- [ ] Decide whether any other technology should show one of the existing demonstrations.
- [x] Confirm the homepage order (what we deliver, how we engineer, technologies, selected work, global presence, clients and testimonials, people, start a project). **Approved by the owner at Phase 4 sign-off verification: the order stays as it is.**
- [ ] Still open from Phase 3 and unchanged: the four items under "Mandatory before launch" in `docs/BACKLOG.md`, client permissions, industry mappings.

## (History) Team checklist as it stood before Phase 6 (17 December 2026): superseded by the table at the top
One list for the whole site. Each line points to the section below that holds the detail. Nothing here has been done on the hosted CMS or database by the build.
- [ ] **Photography and video.** Technology covers, galleries, cut-outs and videos; project covers and galleries; regional and homepage pictures (section "Phase 4", asset specifications and the per-technology and per-project lists). Workshop and installation media and a before/after pair for Inside the Build (section "Phase 5", 3).
- [ ] **Suitability data for the Experience Finder.** For every published technology: kinds of project, objectives, kind of experience, space sizes; engineering-confirmed minimum width, depth AND height where they exist; curated combinations and real incompatibilities (section "Phase 5", 2; how: `docs/content-entry-guide.md` section 11).
- [ ] **Content approvals.** Client names, attribution and logos; confidential company-profile material; team consent and portraits; testimonials (sections "Approvals needed", "Phase 3"). Owner approval of the Finder content and of the Inside the Build content before either is switched on (section "Phase 5", owner decisions).
- [ ] **Migration (owner, pending; the application is already merged).** Phase 5 migration: backup, preflight, apply, verify (`docs/cms-setup.md` section 16). Until then enquiries are stored the earlier way.
- [ ] **Real-device and hosted testing (mandatory before launch).** Real enquiry delivery on the hosted site (stored enquiry, inbox and email agree); real phones (iOS, Android), Safari and Firefox for the Finder, the project brief, Inside the Build and the Phase 4 list (section "Phase 5", 4).
- [ ] **Open content corrections reported by the owner.** Four missing project covers, one project year discrepancy, client publishing and attribution approval (sections "Phase 2", "Phase 3").
- Not on this list by decision: **Marketing & Growth belongs to Enginious OS**, not to the website CMS.

## Phase 5 (December): consolidated team content checklist
**Status (17 December 2026): the Phase 5 application is merged to `main` (`2b3df5b`, PR #15). The hosted migration is PENDING (owner action, not done). The Experience Finder and Inside the Build are NOT enabled. Nothing on the hosted CMS or database was changed by the build.** Both new pages stay invisible until the steps below are done. How to enter everything: `docs/content-entry-guide.md` sections 11 to 13.

### 1. Owner, before anything else
- [x] Review the pull request and the preview; approve the merge. (Approved; merged 17 December 2026 as `2b3df5b`.)
- [ ] After the merge: back up the database, run `supabase/preflight/phase5_preflight.sql`, apply `supabase/migrations/20261219000000_phase5_enquiry_brief.sql`, run the preflight again and compare (`docs/cms-setup.md` section 16). Until this is done the Finder and stage records cannot be created and enquiries are stored the earlier way.

### 2. Experience Finder (CMS > Experience)
- [ ] Create the Experience Finder record (it starts with the standard answers). Review the wording of the answers for the three questions; rename, hide or add.
- [ ] Space sizes: the Finder shows proposed ranges (Small: up to 9 m². Medium: above 9 m² to 36 m². Large: above 36 m²), meaning the area available for the installation itself. **These are proposed editorial defaults pending operational confirmation, not engineering limits.** Confirm or change them in the Finder record ("Small means", "Medium means", "Large means", "Note under the space question"). Recommendations never read these texts.
- [ ] For every published technology, record in Finder preview and suitability: suitable kinds of project, objectives, kind of experience, space sizes. Only what the team would stand behind.
- [ ] Minimum width, depth and height: only engineering-confirmed figures, with "Minimum space confirmed" ticked. Leave empty otherwise. **Enter all three where they exist:** the Finder confirms a fit only when the record holds width, depth and height and the visitor gave all three; with a figure missing it says "Space confirmation required" and names what is missing.
- [ ] Curated combinations ("Works well with") and real incompatibilities ("Do not recommend together with").
- [ ] Optional: one-sentence "Why we recommend it" per technology; technologies that should never be recommended.
- [ ] Publish the technologies, try at least ten realistic answer combinations in the preview (published content), then tick "Show the Experience Finder" and publish the record.

### 3. Inside the Build (CMS > Experience > Inside the Build stages)
- [ ] Write the seven stages (heading, summary, optional body and points): concept and creative development; engineering and prototyping; fabrication and assembly; software and digital content development; hardware and software integration; installation and commissioning; delivered experience and support.
- [ ] Real workshop and installation photographs per stage (landscape, 2400 px wide or more); at least one before/after pair (drawing or render against the finished installation, same framing where possible); short videos where they exist.
- [ ] Supporting facts: only confirmed ones, each ticked "confirmed". No certifications, equipment, capacities or process claims that are not verified.
- [ ] Link each stage to published technologies and projects.
- [ ] Site settings > Inside the Build: optional heading and introduction, tick "Show Inside the Build", publish Site settings.

### 4. After the migration, with the owner's approval (the two open mandatory items)
- [ ] Real enquiry delivery on the hosted site: a general enquiry; a project brief with a reference project and more than twelve technologies; each office. Confirm the stored enquiry, the inbox and the notification email show the same list.
- [ ] Real phones (iOS and Android), Safari and Firefox: the Finder, the project brief, Inside the Build (comparison slider, stage strip), plus the Phase 4 list.

### Owner decisions (Phase 5), recorded 17 December 2026
- [x] **The "Inside the build" link stays in the homepage engineering section** whenever the destination is live (the approved section order is unchanged).
- [x] **"Review my brief" opens the Project Brief** (`/project-brief`).
- [x] **The existing budget ranges are kept for now.**
- [x] **The Experience Finder and Inside the Build stay disabled publicly until the owner approves their content.** Neither was enabled on the hosted CMS by the build.
- [x] **Space ranges (9 m² / 36 m²) are proposed editorial defaults pending operational confirmation.** They describe the choices to visitors; they are not used by any rule and never override a confirmed minimum.
- [ ] Open: approval to apply the Phase 5 migration (after the preflight and a backup).
- [ ] Open: operational confirmation of the space ranges.
- [ ] Open: approval of the Finder content and of the Inside the Build content, then switching each on.
- Retention: the brief answers are part of the enquiry and follow the existing enquiry retention rule (`docs/privacy-retention.md`).
