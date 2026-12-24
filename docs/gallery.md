# Experience gallery (Enhancement 06): how it works

Status: merged as `50c089f` (PR #34) and deployed; the site is not launched. Applies to **Work** (project) and **Technologies** detail pages and the CMS panel **Experience gallery**. No database migration: every new stored value is optional JSON inside the existing record `data`.

## What a visitor sees
- **Work:** a cinematic mosaic with named layouts for 1, 2, 3, 4, 5, 6 items (more are shown in ordered groups: 7 is 4 + 3, never an orphan tile). All / Photos / Films filters appear only when both kinds exist; they are local to the page and keep the editor's order. Every tile is one control (no nested buttons). Compact screens use a gap-free two-column plan.
- **Technologies:** a stage with one large active panel, two angled neighbours (desktop only, no perspective on phones or with reduced motion), previous / next, a progress line and "01 / 05". Three or more items wrap around; two show only the alternate; one stands centred without navigation; none shows no stage. Nothing autoplays or auto-rotates. Choosing a neighbour only selects it.
- **Media theatre** (shared): native `<dialog>`, full-frame media at its own ratio (never cropped), real player controls, a filmstrip with a champagne diamond under the project film, focus restored to the control that opened it, Escape and arrow keys outside the player, swipe outside the player. One player at a time. Opening a film tile is the visitor pressing Play; reaching a film by navigation never starts it.

## Where items come from (precedence)
`lib/gallery.ts` `buildGallery()` is the single source of truth (SSR, hydration, the CMS preview and tests all call it):
1. **Main video** (`video_url`) leads when valid.
2. **Photos**: `gallery` rows (image + caption); only when that list is empty, the earlier caption-free `media` list.
3. **More videos** (`videos` rows).
4. The **Card cover** (`video_poster`) leads the gallery only when there is no Main video and the cover is a photograph.
5. If `gallery_order` is stored it decides the order: named items first in that order, unnamed items appended, stale references ignored. Without it, the order above applies, so **old records render exactly as before**, in the same order.

Each item has a stable reference: `img:<media id>` (a deliberate second use of the same picture is `img:<id>~2`), `film:main`, or `film:<id>` (new films get a stored 8-character id; films saved before this change use a hash of their address). Per-use settings live in `gallery_framing`, attached to the reference, so reordering, replacing and removing never move a caption or crop onto another item. Removing an item prunes its order and framing entries. Nothing is ever written to the global media asset.

## Framing rules
- **Photos:** Fit (whole picture, default for new items), Fill (crop to the frame around a focal point), or Automatic (legacy: Fill only when the picture already matches the frame within about 12%, measured in the browser from the real tile; otherwise Fit).
- **Films:** Format Automatic / Portrait 9:16 / Landscape 16:9 / Square 1:1 / Original. Automatic treats YouTube Shorts as portrait and everything else as landscape. **The video address is never fetched and no third-party player is loaded to find the ratio.** A frame never stretches the video. With Format Automatic only, a direct file's real ratio is adopted inside the theatre once its metadata loads.
- **Duration** ("00:42") appears only when an editor entered it; it is never guessed.
- Private, unpublished, deleted or non-public pictures never reach a visitor (the page reads the public image registry only); the editor warns and the preview omits them.

## Round trip
CMS form state -> `gallery`, `videos`, `gallery_order`, `gallery_framing` in the draft -> publish copies the whole `data` -> `assemble.ts` projects `galleryOrder` / `galleryFraming` -> `galleryData()` -> components. Revisions and restore carry the same fields, so a restored version renders the way it did. `cleanData` (schema) accepts references of the known shapes only (`REF_RE`) and de-duplicates.

## Tests
`src/lib/gallery.test.ts` (precedence, refs, order, plans), `src/lib/gallery-edit.test.ts` (add, remove, replace, reuse, reorder, framing), `scripts/test/e06-editor-e2e.cjs` (CMS journey, save, reopen, undo, publish), `scripts/test/e06-visitor-e2e.cjs` (visitor journeys), `scripts/test/e06-responsive.cjs` (widths, text size, landscape), `scripts/test/e06-perf.cjs` (main vs branch). Fixtures are generated and labelled (`scripts/test/e06-fixtures.cjs`: red TOP, green BOTTOM, blue LEFT, yellow RIGHT edge marks, so any crop is visible). No test uses real client imagery.


## Review pass (PR 34 corrections)
- **Framing** resolves each axis on its own: the item's explicit value (0 counts), else the picture's point in Media, else the centre. The resolved point is passed to every still render; library assets are never changed. **Automatic** shows the whole picture; only an explicit **Fill** crops. Proof: `scripts/test/e06-framing-e2e.cjs` reads rendered pixels (magenta and cyan subjects at known positions) in the CMS preview and on the page.
- **Whole pictures** sit on a blurred copy of themselves (decorative, same file) so mismatched shapes never leave bare panels. Edge marks stay complete: `scripts/test/e06-edges-e2e.cjs`.
- **Layouts** are chosen by orientation family: all upright (tall columns, 3:4 tiles from 768px), all wide, mixed (the approved mosaic with a deliberate lead). A portrait lead is never forced into a wide tile on phones. `scripts/test/e06-layout-e2e.cjs`.
- **Films** have poster choose/change/clear, in-place link replacement, captions, and a "Match poster" shape; Technology labels them "Technology demo". `scripts/test/e06-video-editor-e2e.cjs` (both content types, administrator and editor).
