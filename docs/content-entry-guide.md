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
| Card cover, Photo gallery, Additional videos (Media) | The cover is chosen on its own and need not be in the gallery. Gallery: **Add several from Media** picks many photographs at once; then caption and reorder with the arrows. Focal points are set on the photograph in Media. Video links: YouTube, Google Drive or a direct file, as before. |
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

### Industries (CMS > Industries)
One list of industry names. The page shows how many projects use each and which texts on projects are in no industry. For each such text choose **Add as an industry** or **Record as another spelling** of an existing one; a suggestion is only a suggestion. Projects are never edited from this page. Rename, reorder or remove in Site settings, group Industries; an industry in use cannot be removed. Publish Site settings to make the list public.

### Tags: what publishing means
The tag list is part of Site settings. Publishing **Site settings** makes the list (names, new tags, retirements) public. Publishing a **technology** makes that record's own choice of tags public. A visitor sees a tag on a technology only when both are published. A tag in use cannot be deleted (retire it); a retired tag stays on the records that have it but cannot be added to new ones.

## 4. Testimonials

Quote, name, position, company, related project, optional photograph and logo. Publishing needs the permission box. Never enter a sample or reworded quote.

## 5. Solutions

Set **Commercial offering** on the record that is the page's main entry for Events, exhibitions and brand activations · Experience centres · Permanent installations (one record each). Records without it are listed as supporting services. Fill: What we offer, Who it is for, Typical applications, Delivery process, media, call-to-action label. Relevant technologies and projects can be picked; technologies marked "Suitable for" that offering and projects of that type are added automatically. Each offering has a fixed address: `/solutions#events`, `/solutions#experience-centres`, `/solutions#permanent-installations`.

> Today one record covers experience centres **and** permanent installations. Until it is split into two records, the Permanent installations section shows a short built-in introduction with matching projects and technologies.

## 6. FAQs

Write the question and answer once. Under **Where it appears**, choose the solutions, technologies and regional pages that should show it. It always stays on the Contact page list.

## 7. Regional pages (UAE, Saudi Arabia, Europe)

Optional additions on each region record: highlighted technologies, industries served, photographs, local team (people records), and FAQs (set on the FAQ). Featured projects are picked on the region; otherwise projects whose **Region** is that region are shown. Offices are Dubai, Riyadh and Poznań only: do not add addresses, staff or contact details that are not confirmed.

### Enquiries that start from a case study

- The **Discuss a similar project** button carries the project itself, not a technology. On Contact the visitor sees the project, their own selection, and every technology listed on that project as ticked suggestions they can leave out one by one. So the **Technologies** field of a project decides what is suggested: keep it accurate and complete.
- In CMS > Enquiries the enquiry shows *Selected experiences (n)* exactly as the visitor sent them, and *Reference project* with the title at the time of sending. If the project was renamed since, it says "now titled"; if it was unpublished or removed, it says so. An enquiry can carry the reference project with no technologies at all (the visitor cleared the suggestions).
- Renaming a project or changing its slug does not break links or past enquiries. Do not reuse an old slug for a different project if you can avoid it.
- Contact opens on the office the visitor last chose, otherwise the default office. For a project in one country it only suggests that country's office. Check the *Region* shown on the enquiry rather than assuming it matches the project's location.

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
