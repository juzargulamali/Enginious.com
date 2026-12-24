# Phase 3 content-entry guide (for the website team)

Short and practical. Everything below is optional unless marked **required**. An empty field shows nothing on the public page: there are no placeholder panels, so add only what is true and approved. Saving never publishes; publishing is always its own button.

**Three rules that do not bend**
1. Never estimate a specification, dimension, figure, availability or capability. If it is not confirmed, leave it out.
2. Fields marked *internal* (grey "internal" badge) are never shown to visitors. Put approvals, evidence and private notes only there.
3. A client is never published as a direct client, agency or partner without the approval box and the approved wording.

## 1. Technologies

| Field (group) | What to write | Shown where |
|---|---|---|
| Category (Basics) **required to publish** | One primary category. | Showroom, catalogue filter, breadcrumb |
| Tags (Basics) | Several secondary labels such as Sports, Photography, Simulation. Pick from the list; new tags are created on **Technology tags**. | Catalogue filters and search, technology page |
| Summary, Short answer, What it does | One plain sentence, then the explanation. | Cards, page introduction |
| How visitors interact with it / How it works | Plain language, no jargon. | Technology page |
| Ideal applications | Short phrases, one per line. | Technology page; "used for similar applications" |
| Suitable for | Event or exhibition, Brand activation, Experience centre, Permanent installation. | Technology page; the matching Solutions offering lists the technology automatically |
| Customisation possibilities | What can be tailored. | Technology page |
| Technical specifications | Label, value, optional unit (for example Footprint · 3 x 2 · m). Tick **Confirmed**: an unconfirmed row stops publishing. | Technology page |
| Space and installation requirements | Confirmed needs only (space, power, network, set-up time). | Technology page |
| Available in / Availability note | Markets where it is confirmed available; one short confirmed sentence. | Technology page |
| Related technologies | Optional picks. Left empty, the page suggests technologies sharing tags or the category. | Technology page |
| Related projects (extra) | Usually leave empty: projects list their technologies, and the page finds them. | Technology page |
| Showroom, Video, Media | As before (transparent PNG, animated WebP, card cover, video). | Showroom, cards, page |

**Tags (CMS → Technology tags).** Add, rename, retire or delete tags in one place. A duplicate name is refused. Renaming keeps every technology linked (only the public label changes). **Retire** hides a tag from visitors and from the picker but keeps it on the records; **Delete** is only offered for a tag nothing uses. The page shows how many technologies use each tag and lists them. To tag many technologies at once: Technologies list → tick the rows → choose a tag → **Add tag** or **Remove tag**. Tag changes reach the public site when **Site settings** is published (the page says when that is pending).

## 2. Projects and case studies

A simple project needs only: title, summary, year, location, industry, technologies and a cover. A flagship case study fills more chapters; each appears only when filled.

| Field (group) | Notes |
|---|---|
| Industry (sector), Countries, Region, Location, Year, Project type (Basics) | These drive the Work page filters. **Industry:** start typing and choose a name from the industry list (CMS > Industries); a text that is not in the list shows as its own industry. **Countries:** choose every country the project took place in (search by name). If left empty, the Location is read only when it clearly states countries ("Riyadh, Saudi Arabia", "UAE, Qatar, Oman"); otherwise the editor asks you to choose. **Location** stays free text and is shown as written. |
| Client, Agency or partner credit (Basics) | The partner credit is shown only with its approval box ticked. |
| Overview, The challenge, The creative concept, The engineering solution, Visitor experience, Enginious scope of delivery, Installation and execution (Story) | One short chapter each. Skip any that does not apply. |
| Results and impact (text), Verified figures, Evidence (internal) | Each figure needs **Verified** ticked or publishing stops. Write where it came from in the internal evidence note. No estimates. |
| Card cover, Photo gallery, Additional videos (Media) | The cover is chosen on its own and need not be in the gallery. Use the **Experience gallery** panel (Projects and Technologies): **Add photos** picks many photographs at once, **Add video** takes a YouTube, Google Drive or direct file link; then caption, reorder, choose Display (Fit / Fill / Automatic) and the focal point per item. See `docs/staff-guide-experience-gallery.md`. |
| Technologies, Related projects | Technologies used is the one place that connects a project and a technology. Related projects are optional picks; left empty, similar projects are suggested (shared technology, industry, type). |
| Featured (side panel) | Featured projects lead the Work page and the homepage evidence. |

A testimonial appears on a case study when the **Testimonial** record names that project.

## 3. Clients

| Field | Notes |
|---|---|
| Relationship (public) | Direct client · Through an agency · Agency or partner · End brand · Not confirmed. "Not confirmed" shows the name only and claims nothing. |
| Approved attribution wording, Relationship approved (internal) | **Both required** for any relationship other than Not confirmed. |
| Logo, Logo for dark backgrounds | Only files the client supplied. With no logo the name is shown as text. |
| Related projects | The one place to connect a client and its projects. |
| Permission to show the name publicly, Logo use approved (internal) | **Required.** A client cannot be published without the name permission; a client with a logo (either version) also needs logo approval. To publish a name without a logo, leave both logo fields empty. The same applies to bulk publishing and the reviewed import. Clients that were already live stay live and are listed in Content health until the permission is recorded. |
| Internal relationship notes | How the work really came about. Never public. |
| Shown first (side panel), Order | Featured clients lead the showcase. |

Existing draft clients stay drafts until someone publishes them one by one.

### Client logos: how they are fitted (added 18 December 2026)

**Short version:** upload the logo, look at the **Logo display** preview under the logo fields, leave it on Automatic if it looks right, press **Save draft** if the panel says a measurement is waiting (and anyway after any change), then publish and look at the homepage.

| Topic | What to do |
|---|---|
| **Files** | **Transparent PNG is preferred. Transparent WebP is supported. JPEG is supported where transparency is not needed** (a JPEG has a solid background, so it cannot have its empty border ignored). **SVG is not accepted** (the upload refuses it): export the logo as a PNG instead. At least 600 px on the longer side (a very small file is accepted down to 32 px but looks soft: the editor says "low resolution"). Landscape, square, round, tall and very wide logos all work. An animated WebP is accepted but always shown whole. Do not add extra empty space to the picture yourself and do not put the logo on a coloured square. |
| **Dark-background version** | If the logo is dark (black or navy on transparent), also upload a light or white version in **Logo for dark backgrounds**. The website uses it on the dark showcase. Never recolour a client's logo yourself; use only files the client supplied. |
| **Automatic fitting** | Every client already starts on Automatic. The website gives each logo a container of the same height and picks the width from the logo's proportions. It never crops, stretches or recolours. |
| **Preview** | Choose Desktop, Tablet or Mobile and Normal, Hover or Selected. It is the same code as the website. Tick "With neighbouring logos" to compare against sample shapes (drawn for comparison; they are not clients). Open **Details** to see the original size, proportion and what was measured. **Check the preview before publishing.** |
| **Size** | Move Logo size (50 to 150 %). 100 % is the automatic size. A logo that already fills its space stops growing and a note says the maximum has been reached. |
| **Very narrow or very wide logos** | The website never stretches or crops a logo, so a very tall and thin or very long and flat file ends up tiny. If it does, the panel shows a warning with the size it will really be drawn at. It does not stop you publishing; consider asking the client for an approved alternative logo with a more suitable layout (we never redraw or recolour client artwork). |
| **Transparent space** | If the file has a large empty (transparent) border, the logo looks small. Automatic ignores that border for you; the original file is never changed. White areas, soft shadows and fine details are never treated as empty. Leave it on Automatic unless a logo looks wrong; **Off** shows the whole picture (and the panel then says nothing about ignoring a border), **On** forces it. Each of the standard and dark-background logos has its own setting when separate settings are on. Animated pictures are always shown whole. |
| **Background** | Automatic suits most logos. If a dark logo is hard to see, choose White or Light grey (then the standard logo is shown, inside the rounded container). Transparent removes the backing. The cyan selected outline is always shown. |
| **Advanced** | Format (only if the automatic choice is wrong), alignment (3 x 3), padding (0 to 24 px, scales down on phones), and **separate settings for the dark-background logo** when the two files have different proportions. Reset buttons put each back to Automatic; **Reset to automatic** clears all display settings and never deletes a logo or changes any approval. |
| **Save so the measurement is stored** | If a logo has a large empty border, the panel says so and **Save draft** (or **Save and update live page**) becomes available even though you changed nothing: press it, then publish. Saving is when the server measures the empty border and stores it; a logo without such a border needs nothing. Replacing a file in Media is safe: the old measurement is discarded and measured again on the next save. |
| **Permissions** | Display settings never give permission to show a name or a logo. Name permission and Logo use approved (internal) work exactly as before, and a logo without approval cannot be published. |
| **After publishing** | Open the homepage client strip on a phone and a computer: the selected client must be fully visible, not cut off at the ends of the strip, and look similar in size to its neighbours. |

### Industries (CMS > Industries)
One list of industry names. The page shows how many projects use each and which texts on projects are in no industry. For each such text choose **Add as an industry** or **Record as another spelling** of an existing one; a suggestion is only a suggestion. Projects are never edited from this page. Rename, reorder or remove in Site settings, group Industries; an industry in use cannot be removed. Publish Site settings to make the list public.

### Tags: what publishing means
The tag list is part of Site settings. Publishing **Site settings** makes the list (names, new tags, retirements) public. Publishing a **technology** makes that record's own choice of tags public. A visitor sees a tag on a technology only when both are published. A tag in use cannot be deleted (retire it); a retired tag stays on the records that have it but cannot be added to new ones.

## 4. Testimonials

Quote, name, position, company, related project, optional photograph and logo. Publishing needs the permission box. Never enter a sample or reworded quote.

## 5. Solutions

Set **Commercial offering** on the record that is the page's main entry for Events, exhibitions and brand activations · Experience centres · Permanent installations (one record each). Records without it are listed as supporting services. Fill: What we offer, Who it is for, Typical applications, Delivery process, media, call-to-action label. Relevant technologies and projects can be picked; technologies marked "Suitable for" that offering and projects of that type are added automatically. Each offering has a fixed address: `/solutions#events`, `/solutions#experience-centres`, `/solutions#permanent-installations`.

> Today one record covers experience centres **and** permanent installations. Until it is split into two records, the Permanent installations section shows a short built-in introduction with matching projects and technologies.

### Solutions page layout (hero kit, 19 December 2026)
The page opens with a split hero (the supplied exhibition miniature with numbered 01/02/03 markers that link to the three offerings) and a numbered strip, then one editorial section per offering. **Photographs:** the first picture in an offering's **Media** list becomes the large photograph beside its text (offering 01 left, 02 right, 03 left); further pictures appear as small thumbnails under the text. Without a picture the section is text only; nothing is needed to publish. Strip labels are fixed UI wording ("Events & exhibitions", "Experience centres", "Permanent installations"); the section titles stay your record titles. Supporting services show a small line drawing taken from their first linked technology.

## 6. FAQs

Write the question and answer once. Under **Where it appears**, choose the solutions, technologies and regional pages that should show it. It always stays on the Contact page list.

## 7. Regional pages (UAE, Saudi Arabia, Europe)

Optional additions on each region record: highlighted technologies, industries served, photographs, local team (people records), and FAQs (set on the FAQ). Featured projects are picked on the region; otherwise projects whose **Region** is that region are shown. Offices are Dubai, Riyadh and Poznań only: do not add addresses, staff or contact details that are not confirmed.

### Enquiries that start from a case study

- The **Discuss a similar project** button carries the project itself, not a technology. On Contact the visitor sees the project, their own selection, and every technology listed on that project as ticked suggestions they can leave out one by one. So the **Technologies** field of a project decides what is suggested: keep it accurate and complete.
- In CMS > Enquiries the enquiry shows *Selected experiences (n)* exactly as the visitor sent them, and *Reference project* with the title at the time of sending. If the project was renamed since, it says "now titled"; if it was unpublished or removed, it says so. An enquiry can carry the reference project with no technologies at all (the visitor cleared the suggestions).
- Renaming a project or changing its slug does not break links or past enquiries. Do not reuse an old slug for a different project if you can avoid it.
- Contact opens on the office the visitor last chose, otherwise the default office. For a project in one country it only suggests that country's office. Check the *Region* shown on the enquiry rather than assuming it matches the project's location.

### Company story: photograph and milestones (hero kit, 19 December 2026)
In **Company story, mission, vision and process > Story** there are two optional additions: **Story photograph** (a real, wide photograph, about 3:2 and 1800 px or more; shown beside the story, and the story runs full width without it) and **Steps / milestones** (a verified year or short phrase in the first box, one sentence in the second; they appear as a timeline under the story, and no timeline is drawn when empty). Never enter a date or event that has not been confirmed. The same Steps box still holds the stages of the **Process** record, unchanged.

## 8. Before publishing: the editor helps

- **Needed to publish / Recommended** at the top of the form lists what is missing; "recommended" never blocks.
- Groups fold away; the section menu jumps to a group and shows how many of its fields are filled.
- **Compare with the live version** shows exactly what will change.
- **Content health** (dashboard) collects errors and visitor-facing problems first. Phase 3 adds only grouped reminders (tags not yet public, tags no longer in the list, client approvals not on record, figures without an evidence note); it does not nag about optional fields.

## 9. Bulk entry

There is no spreadsheet import. For many records at once use the list's bulk actions (category, tags, featured, publish) and the gallery's "Add several from Media". See `docs/HANDOVER.md` for why.

## 10. Pictures and demonstrations (Phase 4)
Every new control is optional; a record you never touch behaves as before.
- **Technology > Media.** Real photographs of the technology in use. The first public one becomes the catalogue card and the picture at the top of the page; all of them form the "In use" gallery. Landscape, 3:2, 2400 px wide where possible.
- **Technology > Video > Card cover.** When set, it is the card picture instead of the first Media photograph.
- **Technology > Showroom > Showroom image.** A cut-out of the product on a transparent background. Used on the showroom stage and, when there is no photograph, on the catalogue card.
- **Technology > Media > Card picture presentation.** Leave on Automatic. Choose "Product" to show a photograph of a product on a plain background as a product on a stage, or "Photograph" to fill the card with it.
- **Technology > Interactive demonstration.** *Interactive demonstration*: Automatic shows the matching demonstration where one exists (Tri-Helix, Sliding Screen, Kinetic Wall & Ceiling); choose a type to show one on another technology. *Hide the interactive demonstration* removes it from the page. *Demonstration images* are optional pictures some demonstrations can show inside themselves. The demonstrations are conceptual and are labelled so; do not describe them as exact.
- **With no picture at all** the site shows the technology's line drawing with the word "Illustration". Never upload a stand-in or stock picture as "real": use the honest status in Media, which labels it "Illustrative image".
- **Projects.** The Card cover (or the first gallery photograph) is the Work card, the large opening picture of the project page, the thumbnail on the map and the homepage card. Use the strongest landscape photograph, 2400 px wide or more, with the subject away from the bottom third (the title sits there).
- **Content health > Media readiness** lists, as one line per topic, which published technologies and projects still have no picture.
- **Picture shapes (correction pass).** Landscape photographs fill the card. A narrow portrait photograph is shown whole and centred (never cropped), a transparent cut-out stands whole on the stage, an animated WebP plays as uploaded. You do not choose this: the site decides from the file. Use *Card picture presentation* only to overrule it.
- **Without a picture** the drawing is picked from the technology's name and category and labelled "Illustration".
- **Project brief.** Visitors now see one total everywhere: their own picks plus the technologies of a reference project, counted once. Nothing to enter; make sure each project's Technologies list is correct, because that list is what "Start a similar project" offers.
- **Map.** A place's panel lists every technology used on its published projects. Keep project locations, countries and technologies accurate; the map never guesses.

## 11. Experience Finder: recording what each technology suits (Phase 5)
The Finder never guesses. It recommends a technology only for what its record says, and it tells the visitor which reasons are recorded. An empty field means "not recorded", not "unsuitable": the technology is simply not recommended for that answer.

**Fastest way: CMS > Experience > Finder preview and suitability.** Pick a question (kind of project, objectives, kind of experience, space sizes), tick the boxes across the whole catalogue, save. Only working copies change; publish the technologies when you are happy. Use "Only technologies with nothing recorded" to see what is left.

**Or per technology: Technology > Experience finder.**
- *Suitable kinds of project, Objectives it serves well, Kind of experience.* Tick only what the team would stand behind in front of a client. Three well-chosen ticks are better than ten.
- *Space sizes it suits.* Tick every size it genuinely works in. If sizes are ticked and the visitor chooses a different one, the technology is left out and the visitor is told why, so leave it empty when unsure.
- *Minimum width, depth, height.* Only real, engineering-confirmed figures, in metres. They are used only when **Minimum space confirmed** is ticked, and a record with figures cannot be published without it. Never estimate.
- *Works well with.* Curated combinations you would actually propose together.
- *Do not recommend together with.* Real incompatibilities only. The same technology cannot be in both lists.
- *Why we recommend it.* One plain sentence shown on the result card instead of the summary. No figures that are not verified.
- *Never recommend in the Experience Finder.* For technologies that should stay out of recommendations (still in the catalogue).

**The answers themselves: CMS > Experience > Experience Finder.** Rename, reorder, hide or add answers. Do not change an answer's *key* after technologies have been marked for it (the marks are stored by key; Content health reports marks that point at a removed answer). An answer can also be mapped to a category, a tag or a "Suitable for" project type: technologies that only match through the mapping are shown as **related**, never as recommended.

**Before switching it on.** Open Finder preview and suitability: it lists what still blocks the Finder (it needs at least five published technologies with suitability), shows which answers have no technology behind them, and lets you try any combination of answers. Tick "Show the Experience Finder" and publish the record only when the results read correctly.

**How the Finder decides (so the data you enter does what you expect).**
1. *Hard rules first, for every technology, before anything is scored.* A technology is left out when: it is marked "Never recommend"; sizes are ticked and the visitor chose a different one; the visitor's dimensions cannot meet its confirmed minimum in any orientation; or it is recorded as "Do not recommend together with" something in the visitor's brief (either record may say so).
2. *A technology that is left out is never mentioned positively anywhere*: not as a result, not under "Works well with", not as a curated-combination reason. A partner under "Works well with" needs no marks of its own, but it must pass every hard rule for these answers and this brief.
3. *The visitor's own brief is never changed.* If two chosen technologies are recorded as not recommended together, or a chosen one conflicts with the space given, the Finder explains it under "Worth checking in your brief" and removes nothing.
4. *Space has three outcomes when the visitor types dimensions.* **Confirmed fit**: the record holds width, depth and height, the visitor gave all three, and they are met (the floor plan may be turned; height never swaps). **Left out**: a figure the visitor gave makes it impossible whichever way it is turned (ceiling too low; both floor sides given and too small; or one floor side shorter than the shorter required side). **Space confirmation required**: everything else. The card says what is suitable so far, what the visitor still has to give, what the record does not state, and shows "Minimum installation space: 6 × 4 m, with 3 m clearance." A missing figure is never assumed, earns no points and excludes nothing.
   *No minimum on the record at all:* when the visitor has typed dimensions, the technology keeps its place for its other reasons but is shown under "Space confirmation required" with the sentence that Enginious needs to confirm the installation requirements. No figure is shown, because none is recorded. Enter and confirm all three minimum dimensions to make a confirmed fit possible.
5. *Small, Medium, Large are approximate areas.* They are compared only with the "Space sizes it suits" ticks. They never confirm or override a confirmed minimum: where one exists the card shows it "to check".
6. *No guarantee.* Even a confirmed fit says the team confirms the final fit.
The CMS preview runs exactly the same rules as the public page; try partial dimensions there before switching the Finder on.

**Space ranges shown to visitors.** Finder record > Question: space: "Small means", "Medium means", "Large means" and the note under the question. Empty fields use the proposed defaults (up to 9 m²; above 9 m² to 36 m²; above 36 m²; "the area is the space available for the installation itself"). They are editorial descriptions pending operational confirmation.

## 12. Inside the Build (Phase 5)
- **Stages: CMS > Experience > Inside the Build stages.** One record per stage: heading, summary (required), optional body, "What happens here" points, photographs, one before/after comparison (both pictures, with short labels such as "Drawing" and "Installed"), a video, supporting facts and links to published technologies and projects. Drag to reorder; "Hide this stage" removes one without deleting it.
- **Only real workshop and installation media.** A stage without media shows a line diagram labelled "Illustration". Do not upload a render or stock picture as real: use the honest status in Media.
- **Facts** are shown only when "confirmed" is ticked on the row. No certifications, equipment lists, capacities or process claims that have not been checked.
- **Switch: Site settings > Inside the Build.** The page and its links appear when the box is ticked, Site settings is published and at least two stages are published.

## 13. Project brief and the enquiry inbox (Phase 5)
Nothing to enter. Visitors can review their selection at `/project-brief`, add what they know (kind of project, objectives, place, dates, space, attendance, budget range, notes, files) and send it; the short form at `/contact` stays. In the inbox each enquiry shows a structured brief. Lines marked **Visitor** are as typed and unverified; lines marked **CMS** were checked against published records when the enquiry arrived. "Not checked" means the catalogue could not be read at that moment: confirm the selection with the client.

## 14. Publishing workflow (Enhancement 04: proposed, not live until the owner approves the release)
Short staff version: `docs/staff-guide-cms-publishing.md` (Part A today, Part B after the release). In the editor, **Needed to publish** now lists exactly what the server will refuse, including a client's name permission. After a refused publish, the cursor lands on the first field to fix. Lists have Ready / Blocked / Awaiting section start / Could not be checked filters.
