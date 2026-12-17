# Performance report

All numbers come from `scripts/perf/measure.cjs` (raw JSON in `docs/perf/`). It drives a real Chromium through scripted interactions and records frame pacing (requestAnimationFrame intervals), long tasks, Event Timing latency, React commits (via the DevTools hook) and main-thread time (CDP `Performance.getMetrics`). Each figure is the **median of 2-3 runs**.

**Read this honestly.** The test browser renders in software (no GPU) on a shared machine, so absolute numbers are not what a visitor's laptop or phone will show. What *is* meaningful is the comparison under identical conditions, and **CPU x4 throttling** (a modest laptop or mid-range phone) which exposes headroom problems that a fast machine hides. *Zero console errors and 60 fps on a fast machine did not mean the page was smooth*: the original homepage was already "60 fps" at normal speed while burning a fifth of the main thread doing nothing.

Before = commit `90dcf87` (the deployed Milestone 1). After = this revision. GPU paint cost cannot be measured here; where I removed GPU-heavy patterns without a measurement I say so.

## 1. Findings (what was actually slow, and why)

1. **The homepage canvas was the dominant cost: about 98% of idle homepage work.** An idle homepage used 17.9% of the main thread at normal speed and 78.5% at 4x CPU. Controlled experiment: with only the canvas disabled the same page used 0.8% / 1.7%. The loop (780 points, additive blending, 60 fps, never pausing while visible) scales with pixel count, so Retina screens suffer most: at device-pixel-ratio 2 the old idle page used 44.1% (normal speed) and **99.6% at 4x, dropping to 35 fps with 32 frames over 33 ms in five seconds**. That is what "laggy" looked like on the reviewer's machine: no headroom left for scrolling, clicks or hover. (Why the visual also failed to start in their browser is unknown; the canvas is gone, so that failure mode no longer exists.)
2. **Gallery navigation cost is style recalculation from the card transitions.** Removing the 0.7 s card transform transition cut style work by 60% (180.8 to 72.7 ms per 8 clicks at 4x); removing the glow/box-shadow cut it by 29%; removing the halo and portrait backgrounds cut nothing (-7%). React was not the problem: one commit per click, no extra renders.
3. **Showroom pointer movement cost is style invalidation, not paint.** Hiding the floor (-9%) or removing the SVG drop-shadow filter (no change) did little; removing the transitions on the pointer-driven transforms cut it by 28%. Pointer events were also writing styles on every event instead of once per frame.
4. **Route transitions are acceptable but not free**: median 77 ms (normal) / 165 ms (4x) per hop, with 4 React commits per hop and one 78 ms long task at 4x. Mostly hydration of the destination page.
5. **Precautionary, not measured:** a fixed full-page background + masked fixed grid, `backdrop-filter` on the sticky header and every panel, and SVG drop-shadow filters. They force full-viewport repaints on real GPUs but cost nothing visible in this software renderer, so no honest number exists. They were removed anyway.

## 2. Before / after: homepage

Main-thread busy time while the page is idle or being interacted with (lower is better). Frame drops = frames over 33 ms.

| Scenario | Before | After |
|---|---|---|
| Idle 5 s, desktop, CPU x1 | 17.9% busy, 60 fps, 0 drops | 2.1% busy, 60 fps, 0 drops |
| Idle 5 s, desktop, **CPU x4** | 78.5% busy, 60.2 fps, 0 drops | 7.8% busy, 60.2 fps, 0 drops |
| Pointer sweep 4 s, desktop, CPU x1 | 19.5% busy, 60.1 fps, 0 drops | 5.4% busy, 60.2 fps, 0 drops |
| Pointer sweep 4 s, desktop, **CPU x4** | 82.7% busy, 59.2 fps, 1 drops | 20.9% busy, 60.1 fps, 0 drops |
| Idle 5 s, **Retina (DPR 2), CPU x4** | 99.6% busy, 35 fps, 32 drops | 7.4% busy, 60.2 fps, 0 drops |
| Pointer sweep, **Retina (DPR 2), CPU x4** | 100.3% busy, 36.8 fps, 17 drops | 19.1% busy, 60.1 fps, 0 drops |
| Idle 5 s, **phone viewport (390 px, DPR 2), CPU x4** | 99.3% busy, 47.2 fps, 14 drops | 7.3% busy, 60.2 fps, 0 drops |
| Pointer/touch sweep, phone, CPU x4 | 99.8% busy, 40.2 fps, 5 drops | 18.7% busy, 60.2 fps, 0 drops |
| Scroll whole page, phone, CPU x4 | 47.3% busy, 53.3 fps, 4 drops | 38.9% busy, 58.7 fps, 3 drops |
| Scroll whole page, desktop, CPU x4 | 33.6% busy, 60.1 fps, 0 drops | 38% busy, 54.9 fps, 3 drops |

**Scrolling got slightly worse, and that is expected:** the new homepage is about twice as long (roughly 6,600 px against 3,300 px) with a map, a reel and more sections, so a full scroll does more layout (121 ms against 12 ms at 4x) and shows 3 frames over 33 ms against 0 in this test. I checked whether `content-visibility` caused it: with it off, scroll is the same (3 frames over 33 ms) but idle load triples (21% against 7.8%), so it stays. Next improvement candidates: fewer sections visible at once on mobile and lazy-loading the map image.

## 3. Before / after: other interactions (CPU x4)

The gallery and showroom pages have **not been redesigned yet** (they are in the rollout). The changes so far are small, targeted fixes: pointer writes throttled to one per frame, pointer-driven transitions removed, filters removed, `will-change` on gallery cards.

| Interaction | Before | After |
|---|---|---|
| Gallery: next x8 | style 180.8 ms, worst input delay 64 ms, 0 drops | style 155.6 ms, worst input delay 64 ms, 0 drops |
| Gallery: drag/swipe x4 | style 137.7 ms, worst input delay 40 ms, 0 drops | style 125.7 ms, worst input delay 40 ms, 0 drops |
| Showroom: select every exhibit | style 80 ms, worst input delay 136 ms, 2 drops | style 47.4 ms, worst input delay 88 ms, 1 drops |
| Showroom: pointer sweep 3 s | style 248.7 ms, worst input delay 56 ms, 0 drops | style 201.1 ms, worst input delay 32 ms, 0 drops |
| Showroom: category switches | style 55.2 ms, worst input delay 80 ms, 0 drops | style 53.8 ms, worst input delay 64 ms, 0 drops |
| Route transitions x4 | style 39.7 ms, worst input delay 64 ms, 6 drops | style 45.5 ms, worst input delay 48 ms, 3 drops |

Honest read: showroom *select* improved clearly (style -41%, one fewer React commit, worst input delay 136 to 88 ms); the pointer sweep improved 19%; the gallery and category switches barely moved (-14% / ~0). The gallery and showroom need the same treatment as the homepage (transform-only, compositor-driven motion), which is scheduled with their redesign. Route transitions are unchanged within noise.

## 4. Design rules that follow (apply to every page)
- No canvas or per-frame JavaScript loops for decoration. Motion is CSS transforms on a handful of elements; JavaScript only runs while the visitor is actively dragging or a spring is settling, then stops.
- Write transforms directly to the few moving elements instead of changing inherited CSS variables (which invalidates a whole subtree).
- One style write per animation frame for pointer-driven effects; mouse only (no pointer parallax on touch).
- No `backdrop-filter`, no SVG/CSS `filter` on animated content, no fixed full-page backgrounds.
- `content-visibility: auto` on below-the-fold sections.
- Decorative animations pause when offscreen; reduced-motion removes them; the hero is plain HTML+CSS, so it works with JavaScript disabled.

## 5. Reproduce
```bash
npm run build && npx next start -p 3300 &
NODE_PATH=$(npm root -g) node scripts/perf/measure.cjs --base http://localhost:3300 --label run --rates 1,4 --runs 3 --out docs/perf/run.json
NODE_PATH=$(npm root -g) node scripts/perf/hero-test.cjs http://localhost:3300   # behavioural checks
```
Options: `--view mobile`, `--dpr 2`, `--only home,gallery,showroom,routes`, `--css file.css` / `--init file.js` for controlled experiments (`docs/perf/exp-*.json` are those experiments).


---

# Revision 3: showreel homepage (measured performance, reported separately from visual approval)

**What this does and does not cover.** The build environment cannot reach YouTube, so *the real showreel was never loaded*. Numbers below are for (a) the page with the video layer absent (YouTube blocked: poster/stage only) and (b) a self-hosted `<video>` playing a generated 4 s test clip, as a proxy for the page cost of a playing file. **The cost of the YouTube player itself (third-party scripts, decoding) is not measured and must be tested on the deployed preview.** Same harness, same conditions as the earlier sections (software rendering, CPU x4 throttle ~ a modest laptop/phone).

## Homepage, three generations (desktop, CPU x4)
| Scenario | Original canvas hero | Kinetic Tower hero (rev 2) | Showreel + connected scenes (rev 3, video absent) |
|---|---|---|---|
| Idle 5 s | 78.5% busy, 60.2 fps, 0 slow frames | 7.8% busy, 60.2 fps, 0 slow frames | 11% busy, 60 fps, 0 slow frames |
| Pointer sweep 4 s | 82.7% busy, 59.2 fps, 1 slow frames | 20.9% busy, 60.1 fps, 0 slow frames | 29.5% busy, 59.9 fps, 0 slow frames |
| Scroll whole page | 33.6% busy, 60.1 fps, 0 slow frames | 38% busy, 54.9 fps, 3 slow frames | 44.5% busy, 51 fps, 6 slow frames |
| Route transitions (median hop) | 165 ms | 158 ms | 156 ms |

Other conditions for rev 3: Retina (DPR 2) idle **10.9% busy, 60 fps, 0 slow frames**; phone viewport (390 px, DPR 2) idle **12.3% busy, 60.2 fps, 0 slow frames**, pointer/touch sweep 28% busy, 60.1 fps, 0 slow frames, scroll 50.7% busy, 56.1 fps, 3 slow frames. (Original canvas hero on the same phone viewport: idle 99.3% busy, 47.2 fps, 14 slow frames.)

With a playing self-hosted video (test clip), desktop CPU x4: idle 11.2% busy, 60 fps, 0 slow frames, pointer sweep 22.3% busy, 60.1 fps, 0 slow frames, scroll 42% busy, 51.3 fps, 6 slow frames; at normal speed idle 3.3%. Video decode is largely off the main thread, so a self-hosted file costs little here; a real H.264 1080p file on real hardware will be hardware-decoded.

## What the measurements say
- **Idle and pointer interaction stay light**: ~11% / ~29.5% main-thread at 4x, 60 fps, zero slow frames, on desktop, Retina and phone viewports. The original canvas hero was at 78% to 100% busy in the same conditions.
- **The neon light is not free.** Controlled experiment (4x): with every travelling light hidden, idle load fell from 10.2% to 3.7% (style work 114.4 ms to 0 ms per 5 s). That is the price of the effect the brief asks for; it is paused offscreen and removed for reduced motion. At normal speed the whole page idles at ~3%.
- **Scrolling is the weak spot and it is not fixed.** At 4x with a 5,000 px/s scripted scroll of a 6,600 px page, 6 frames exceed 33 ms (worst ~100 ms). Isolating suspects did not find one cause: hiding the spine (6 slow frames), hiding all neon light (5), hiding the five heaviest scenes (4) or disabling `content-visibility` (5, and idle load jumps to 36.2%) each moved it by 1 to 3 frames at most. The cost is first-time layout and style of each scene as it enters view. Layer-promotion and containment changes I tried afterwards did **not** help (7 slow frames) and are kept only because they are harmless. A real wheel or touch scroll is slower than this stress test and GPUs rasterise far faster than this software renderer, but that is not demonstrated here.
- **Route transitions are unchanged** (~156 ms median at 4x; one ~89 ms long task on the first hop).
- **Not measured at all:** the YouTube player, real devices, real networks, GPU paint cost.

Reproduce: `scripts/perf/measure.cjs` (see section 5 above); behavioural checks `scripts/perf/home-test.cjs` (YouTube stubbed, 25 checks; `file` mode, 8 checks) and `scripts/perf/site-test.cjs`.


---

# Revision 4: photography system, world map, people, company, contact and scroll choreography (measured; separate from visual approval)

Same harness and conditions as above (software rendering, CPU x4 ~ modest laptop/phone, median of 3). The YouTube player and real devices are still **not** measured; no photographs were added this round (see docs/licences/README.md), so image cost is not measured either.

| Scenario (CPU x4) | Revision 3 | Revision 4 |
|---|---|---|
| Idle 5 s, desktop | 11% busy, 60 fps, 0 slow frames | 14.2% busy, 60.2 fps, 0 slow frames |
| Pointer sweep, desktop | 29.5% busy, 59.9 fps, 0 slow frames | 32.6% busy, 60 fps, 0 slow frames |
| **Scroll whole page, desktop** | 44.5% busy, 51 fps, 6 slow frames | **53% busy, 39.3 fps, 21 slow frames** |
| Idle / pointer / scroll, phone viewport | n/a | 11% busy, 60.2 fps, 0 slow frames / 28.8% busy, 60.1 fps, 0 slow frames / 55.7% busy, 48.5 fps, 10 slow frames |

**Regression, stated plainly:** idle and pointer interaction stay light, but **scrolling the whole page is clearly worse** (slow frames 6 to 21; about 21 React commits per scroll). The cause is the new scroll choreography itself: scenes that react to scroll (capability reveals, tower stage changes with its spring, showroom exhibit changes, evidence scale, people depth, map) do real work while the page moves, and the map and gallery add more elements. The test scroll (about 5,000 px/s on a throttled CPU, software renderer) is harsher than a real wheel or touch scroll, and a GPU will rasterise far faster, but that is not demonstrated here. Candidate fixes, not yet done: stop re-rendering React on stage changes during scroll (write class names directly), cheaper `content-visibility` hints for the map and gallery, and drop the showroom auto-step on touch.

Checks: `scripts/perf/round4-test.cjs` (46), `home-test.cjs` (25), `site-test.cjs` (23): all pass.

## Revision 5 (round 5)

Method: Playwright + CDP, CPU x4 throttle, software rendering (no GPU), local production build. Synthetic only. Deployed preview is not reachable from the build sandbox and no real device was tested.

Whole-page scroll (`measure.cjs`, desktop, x4): before (round 4) 21 slow frames, ~39 fps. After: 20 slow frames, 43 fps. Mobile (390, dpr 2, x4): 7 slow frames, 52 fps. Idle and pointer sweep stay at 60 fps.

Per-scene (`scene-profile.cjs`, x4, median of 3; files `docs/perf/scenes-before.json`, `scenes-after1.json`, `scenes-after3.json`):

| | slow frames | script ms | style ms | React commits |
|---|---|---|---|---|
| before | 18 | 318 | 392 | 25 |
| after (adds the new Clients scene) | 19 | 307 | 455 | 13 |

Honest read: the regression is **not fully fixed**. Script time (-3%, -11% excluding Clients) and React commits (25 to 13) fell, and the showroom, projects and people scenes are clean. The tower (engineering, 8 slow frames) and hero (5) still miss 60 fps under x4 software rendering; their cost is style recalculation and software compositing (Layerize, DoDrawQuad), not JS. Style ms did not fall overall. We do not assume a GPU or real device will fix this; it has to be confirmed on hardware.

Changes made: tower driven by CSS transitions with imperative writes (no JS spring loop); showroom toggles attributes directly with no inherited colour transition; map reveal is CSS-driven by container data attributes; clip-path beams replaced by SVG-data-URI backgrounds; shared scroll bus; section `contain-intrinsic-size` set to measured heights (fixes anchor jumps landing on the wrong section); map reveal observer moved to the map frame (it never fired on the tall container).

Next candidates: fewer paint layers in the tower (flatten preserve-3d further), fewer large gradients in the hero, test on a real mid-range phone.

## Revision 6 (round 6): hero and tower investigation

Same environment as revision 5 (Playwright + CDP, CPU x4, software rendering, local production build, 1440 x 900, same wheel sequence: 140 px steps every 28 ms). Synthetic only; no real device and no GPU were tested, and none is assumed to help.

**Fair before/after.** The previous commit (6589359) and the current build were run alternately, 2 x 3 runs each, same scenes. Shared scenes (everything except Clients), total slow frames: before 18 and 20, after 22 and 20. Script ms about 280 and style ms about 440 in both. **No measurable change.** Clients (new in round 5): 0 slow frames in every run, reported separately. Mobile (390 x 844, dpr 2): hero 1 to 2 slow frames, tower 2 to 3, before and after; already acceptable.

**Per-effect experiments** (CSS injected one at a time, desktop). Pages without the home page's scenes scroll the same distance at 0 slow frames (/company, /privacy, /insights, /company/team), so the floor in this environment is clean. On the home page the first 2400 px (hero, capabilities, start of tower) gave 9 to 13 slow frames. No single effect explains it:
- Hiding any one of: tower sway, face shading, face shadow, orbit/turntable, tower glow, hero pillars/ring/floor, hero beams, hero spot, neon lights, will-change hints, content-visibility, shorter face transitions: all within run-to-run noise (about +/-3 frames).
- Hiding the hero media alone: 3 to 11. Capabilities cards alone: 3 to 8. Tower alone: 6 to 9.
- Hiding the capabilities cards and the tower together: 1 to 2 slow frames at 57 fps. Hiding all three: 0.
- Composited layers on the home page at that position: about 100 (18 tower faces, 25 neon comet/edge layers, 15 card layers, glow, tags). With the cards flattened and the comets removed: 60 layers and about 6 slow frames. So cost tracks layer count under software compositing (Layerize about 290 ms and software draw about 900 ms per scene run), not any one effect.

**Changes kept** (small, safe): card spotlight layer promoted only on hover; tower idle sway paused when the tower is not on screen; map selection pulse runs only after the map has revealed; on phones the tower drops idle sway, face shading and the orbit. Layers fell from 102 to 90; slow frames did not change measurably. The neon flowing lines were left as they are because removing them alone did not measurably help and they are part of the creative direction.

**Not fixed, and why.** Getting the home page to 60 fps in this environment needs the layer count roughly halved (faces, comets and card layers together), which means changing the look (fewer comets, static cards, flatter tower), not a rendering tweak. Not done without your direction. Whether it matters on real hardware is unknown: check on a mid-range phone and a laptop without a discrete GPU before deciding.

Also fixed: `contain-intrinsic-size` per section (anchor jumps), map reveal observer, header wrapping.

## Phase 4 (visual storytelling): rules kept and local measurements
Rules kept: transform and opacity only; no canvas, WebGL, `filter` or `backdrop-filter`; demonstrations load only near the viewport and stop when off screen; reduced motion and data saving show a static state; no scroll-driven animation and no scroll hijacking; images are responsive `srcset` WebP with explicit dimensions, lazy below the fold. No dependency was added.

**How measured (16 December 2026, local lab, not field data):** production builds of `ae5a16d` (before) and the Phase 4 branch (after) on the same machine, same local database with the same labelled fixture pictures; headless Chromium, a fresh browser context per run, median of three; phone rows emulate a 390 px touch device with CPU slowed four times; no network throttling, so LCP is far lower than a real visitor will see and only the comparison is meaningful. "Slowest interaction" is the longest event duration seen while opening the brief or a filter and scrolling the page: an INP proxy, not INP. JS and CSS are compressed bytes transferred from the site itself.

| Page (viewport) | JS transferred before → after (kB) | CSS before → after (kB) | LCP before → after (ms) | CLS before → after | Slowest interaction before → after (ms) |
|---|---|---|---|---|---|
| home (desktop 1440) | 242 → 241 | 41 → 49 | 188 → 220 | 0 → 0 | 112 → 112 |
| technologies (desktop 1440) | 242 → 241 | 41 → 49 | 160 → 160 | 0 → 0 | 272 → 64 |
| tech-detail (desktop 1440) | 251 → 252 | 41 → 49 | 104 → 140 | 0 → 0 | 256 → 56 |
| work (desktop 1440) | 251 → 250 | 41 → 49 | 172 → 116 | 0 → 0 | 240 → 104 |
| case-study (desktop 1440) | 251 → 250 | 41 → 49 | 104 → 96 | 0 → 0 | 224 → 16 |
| uae (desktop 1440) | 251 → 250 | 41 → 49 | 872 → 896 | 0 → 0 | 264 → 96 |
| contact (desktop 1440) | 235 → 233 | 40 → 44 | 128 → 148 | 0.275 → 0 | 224 → 56 |
| home (phone 390, CPU ×4) | 213 → 216 | 35 → 39 | 296 → 456 | 0.262 → 0.09 | 264 → 416 |
| technologies (phone 390, CPU ×4) | 203 → 208 | 33 → 39 | 244 → 304 | 0 → 0 | 280 → 256 |
| tech-detail (phone 390, CPU ×4) | 251 → 218 | 41 → 43 | 248 → 272 | 0 → 0 | 216 → 232 |
| work (phone 390, CPU ×4) | 222 → 227 | 35 → 43 | 268 → 340 | 0 → 0 | 368 → 304 |
| case-study (phone 390, CPU ×4) | 251 → 250 | 41 → 49 | 212 → 220 | 0 → 0 | 184 → 192 |
| uae (phone 390, CPU ×4) | 240 → 243 | 39 → 47 | 1556 → 1320 | 0 → 0 | 328 → 240 |
| contact (phone 390, CPU ×4) | 235 → 233 | 40 → 44 | 1284 → 1392 | 0 → 0 | 184 → 208 |

What the numbers say: no dependency was added and the JavaScript sent per page is unchanged within a few kilobytes (demonstration code is loaded only on a technology page that has one, when it nears the viewport; the phone technology page transfers less than before because the old Tri-Helix demonstration was part of the page bundle). CSS grew by 4 to 8 kB compressed. LCP is within noise of the baseline on this machine. CLS is 0 everywhere except two cases. Contact on desktop had a layout shift before Phase 4 (the footer was drawn, then pushed down when the form appeared: 0.275); it is removed by reserving the form's height. **Known and not fixed:** on a phone the homepage records a layout shift while scrolling through the tower section, because scrolling opens the next stage panel and the panels below move. It existed before Phase 4 (0.262), depends on scroll timing (two Phase 4 runs measured 0.266 and 0.09) and is recorded in `docs/BACKLOG.md` as a follow-up. The interaction column is noisy under the ×4 CPU slowdown (the phone homepage read 256 ms in one Phase 4 run and 416 ms in another; the baseline read 264 ms), so it shows no regression and no proven improvement on phones; on desktop every page is at or under about 110 ms. Targets (LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1) must be confirmed with field data on the hosted site with real photographs; that could not be measured from the build session.

## Phase 4 correction pass: controlled comparison (16 December 2026)
**These are local lab measurements, not real-world Core Web Vitals.** Field data can only come from real visitors on the hosted site.

**Method (identical for both builds):** production builds of `3e234b9` (before) and the correction-pass code (after) on the same machine; the same local database content, seeded by the same scripts: 62 technologies (20 starter records plus 42 labelled test records) with fixture pictures in portrait, landscape, transparent and animated formats; headless Chromium; a fresh browser context per run; five runs, median reported; phone = 390 x 844 with touch and CPU throttled x4, desktop = 1440 x 900 unthrottled; each run loads the page, scrolls the whole page in 500 px steps, then performs the listed interactions. CLS is the sum of all unexpected shifts in the run. "Interaction" is the longest event duration reported for that single tap or click. The earlier report compared different datasets (0.262 → 0.090 CLS, 264 → 416 ms); those figures are superseded by this table.

| Page | CLS before (range) | CLS after | LCP before → after (ms) | Interactions, median before → after (ms) |
|---|---|---|---|---|
| Home, phone | 0.488 (0.428 to 0.543) | 0 | 372 → 316 | brief button 104 → 112; map view 104 → 136; map list item 24 → 32 |
| Technologies, phone | 0 | 0 | 332 → 352 | add to brief 112 → 144 |
| Technology page (Tri-Helix), phone | 0 | 0 | 292 → 220 | configuration 64 → 72 |
| Technology page (Kinetic), phone | 0 | 0 | 252 → 268 | pattern 216 → 168 |
| Contact, phone | 0 | 0 | 1264 → 1100 | project type 24 → 24 |
| UAE, phone | 0 | 0 | 1504 → 1304 | none measured |
| Home, desktop | 0.045 | 0 | 196 → 196 | brief button 136 → 120; map view 56 → 72; map list item 16 → 16 |
| Technologies, desktop | 0 | 0 | 208 → 188 | category 72 → 56; add to brief 16 → 32 |
| Technology page (Tri-Helix), desktop | 0 | 0 | 188 → 152 | configuration 24 → 128 |
| Technology page (Kinetic), desktop | 0 | 0 | 168 → 148 | pattern 48 → 48 |
| Contact, desktop | 0 | 0 | 168 → 132 | project type 0 → 0 |
| UAE, desktop | 0 | 0 | 872 → 964 | none measured |

**Confirmed causes and what was done.**
- *Homepage layout shift on phones (confirmed, fixed).* Every shift came from the tower's accordion: scrolling changes the stage, a different panel opened, and the panels and the next section moved. At catalogue scale it measured 0.43 to 0.54, well above the 0.1 target. The text is now three fixed steps and one constant-height panel: 0 in every run, phone and desktop.
- *Kinetic pattern change on phones (confirmed, improved).* Changing pattern rewrote a style value on 96 tiles from script. Each tile now carries its phase for every pattern and the pattern attribute selects one: 216 → 168 ms.
- *Found and fixed during this pass.* A new fade-in on the picture at the top of technology pages delayed the largest paint (about 0.3 s → 1.0 s in the lab phone run); page-top pictures no longer fade.
- *Slower, and left as is.* Tri-Helix configuration on desktop 24 → 128 ms: configurations now turn the sections one after another with shading on every face. Map view change on phones 104 → 136 ms: the labels are re-placed for the new view. Both stay under 200 ms in this lab run; the differences of a few tens of milliseconds elsewhere are within run-to-run variation (see the ranges in the raw results).
- *Checked, no problem found.* Catalogue image loading with 62 technologies (lazy, sized, no shift); demonstrations and the map stop animating off screen and under reduced motion (asserted in `phase4-fix-e2e`).
- *Not measurable here.* YouTube posters and players are blocked in the build session, so the showreel's real cost and the real LCP of the homepage are unknown; real phones were not used.

## Phase 5: controlled comparison (17 December 2026)
**These are local lab measurements, not real-world Core Web Vitals.** Field data can only come from real visitors on the hosted site.

**Method (identical for both builds):** production builds of `main` `4b87c96` (before) and the Phase 5 branch (after), run one after the other on the same machine against the **same local database, seeded once**: the starter content adopted into the CMS, 62 technologies (20 starter plus 42 labelled test records) with fixture pictures, plus the Phase 5 fixtures (Finder record, suitability data, seven labelled build stages) with both new pages switched on, so the branch is measured with its extra links present. Same script, viewports and throttle as the Phase 4 correction pass (phone 390 x 844, touch, CPU x4; desktop 1440 x 900; fresh browser context per run; five runs, median; load, scroll the whole page, then the listed interactions). Everything on these pages is fixture content, not hosted content.

| Page | CLS before | CLS after | LCP before → after (ms) | Interactions, median before → after (ms) |
|---|---|---|---|---|
| Home, phone | 0 | 0 | 268 → 296 | brief button 80 → 80; map view chip 128 → 128; map marker list 32 → 24 |
| Technologies, phone | 0 | 0 | 280 → 328 | category chip 0 → 0; add to brief 112 → 112 |
| Technology page (Tri-Helix), phone | 0 | 0 | 244 → 256 | demo preset 88 → 80 |
| Technology page (Kinetic), phone | 0 | 0 | 232 → 224 | demo pattern 152 → 152 |
| Contact, phone | 0 | 0 | 1144 → 1232 | project type chip 24 → 24 |
| UAE, phone | 0 | 0 | 1392 → 1428 | none measured |
| Experience Finder (new), phone | n/a | 0 | 160 | answer option 64; next question 80 |
| Inside the Build (new), phone | n/a | 0 | 256 | stage link 72 |
| Project brief (new), phone | n/a | 0 | 160 | none measured |
| Home, desktop | 0 | 0 | 188 → 192 | brief button 120 → 120; map view chip 96 → 96; map marker list 16 → 16 |
| Technologies, desktop | 0 | 0 | 216 → 168 | category chip 56 → 64; add to brief 32 → 32 |
| Technology page (Tri-Helix), desktop | 0 | 0 | 172 → 172 | demo preset 136 → 128 |
| Technology page (Kinetic), desktop | 0 | 0 | 148 → 140 | demo pattern 48 → 48 |
| Contact, desktop | 0 | 0 | 136 → 132 | project type chip 16 → 0 |
| UAE, desktop | 0 | 0 | 1032 → 976 | none measured |
| Experience Finder (new), desktop | n/a | 0 | 96 | answer option 48; next question 48 |
| Inside the Build (new), desktop | n/a | 0 | 128 | stage link 32 |
| Project brief (new), desktop | n/a | 0 | 84 | none measured |

**What the numbers say.**
- *Existing pages: no regression.* Layout shift is 0 everywhere, before and after. LCP and interaction differences are a few tens of milliseconds in both directions, within run-to-run variation of this lab setup.
- *Found and fixed during this pass.* The first branch measurement showed a small phone layout shift on the homepage (0.004 to 0.033 across five runs; `main` 0). Cause: the new "Inside the build" link on the tower's engineering stage wraps to a second line on a narrow screen, and the invisible sizing copies that fix the panel's height did not contain it, so the panel grew on that one stage and moved the showroom below. The sizing copy now carries the same link; five runs on the rebuilt branch measure 0. The homepage rows above are from that final build; the other branch rows were measured on the build immediately before this one-line homepage change.
- *New pages.* No layout shift; LCP and interactions are in the same range as the lightest existing pages. They add no dependency: the journey, comparison slider and Finder use CSS, inline SVG and native controls, nothing animates off screen, and reduced motion is respected (asserted in `phase5-e2e`).
- *Not measured.* The project brief has no option control on its first step, so no interaction was timed there. YouTube is blocked in the build session, so real video cost is unknown. No real phone was used.

Reproduce: seed with the helpers in `scripts/test/lib-fixtures.cjs` and `scripts/test/lib-phase5.cjs`, serve each production build on the same database, and run the same measurement script against both.

## Phase 6: controlled comparison (17 December 2026)
**These are local lab measurements, not real-world Core Web Vitals.** Headless Chromium on a shared build machine, emulated phone (390 px, CPU slowed four times) and desktop (1440 px). No real phone, Safari or Firefox. Field data can only come from real visitors on the hosted site after launch. YouTube was unreachable from the build session, so no video was loaded in either run.

**Method (identical for both builds):** production builds of `main` `83a3038` (before) and the Phase 6 branch (after), one after the other on the same machine, each on a freshly reset local database seeded by `scripts/test/seed-rich.cjs` (labelled fixtures). `scripts/test/perf-compare.cjs`, three runs per page and viewport, median reported. Each run loads the page, scrolls it to the end, then makes one interaction (Home: brief button; Work: a filter chip; Contact: a project-type chip; "not measured" where the script found no suitable control).

| Page | LCP ms (main → candidate) | CLS | One interaction, ms | Script transferred, KB | All transferred, KB |
|---|---|---|---|---|---|
| Home, phone, CPU x4 | 316 → 280 | 0 → 0 | 112 → 104 | 269 → 278 | 619 → 647 |
| Work listing, phone, CPU x4 | 360 → 280 | 0 → 0 | 32 → 24 | 277 → 278 | 644 → 649 |
| Case study, phone, CPU x4 | 264 → 248 | 0 → 0 | not measured → not measured | 277 → 278 | 526 → 529 |
| Region (UAE), phone, CPU x4 | 1516 → 1568 | 0 → 0 | not measured → not measured | 228 → 229 | 514 → 515 |
| Enquiry (Contact), phone, CPU x4 | 1328 → 1280 | 0 → 0 | 16 → 24 | 261 → 262 | 592 → 594 |
| Home, desktop | 220 → 208 | 0 → 0 | 112 → 136 | 277 → 278 | 675 → 671 |
| Work listing, desktop | 120 → 140 | 0 → 0 | 16 → 16 | 277 → 278 | 646 → 650 |
| Case study, desktop | 116 → 128 | 0 → 0 | 16 → 16 | 277 → 278 | 632 → 634 |
| Region (UAE), desktop | 960 → 976 | 0 → 0 | not measured → not measured | 277 → 278 | 666 → 669 |
| Enquiry (Contact), desktop | 132 → 140 | 0 → 0 | 16 → 16 | 261 → 262 | 592 → 594 |

**Reading:** no page is slower or less stable in a way that exceeds run-to-run noise (differences of 10 to 80 ms at these durations are noise). Layout shift is 0 everywhere. Script weight grows by about 1 KB (the event map and the click listener). Targets are LCP 2.5 s or less, CLS 0.1 or less, INP 200 ms or less at the 75th percentile **in the field**; the lab numbers are inside them, which does not prove the field will be. The slowest lab LCP values are the regional page and Contact on the emulated phone (about 1.3 to 1.6 s, the same on `main`); the cause was not investigated because both are inside the target and unchanged.

**Not changed in Phase 6:** no image, font, video or animation behaviour was altered; nothing here needed a performance fix. **Fixed for reflow (accessibility, not speed):** the header and the card grids no longer scroll sideways at 320 CSS px.

**After launch (owner / operations):** read field Core Web Vitals from real visitors (Search Console's report once the site is indexed, or the analytics provider if one is approved) at 7 and 30 days, and compare with these targets. See `LAUNCH.md` section E.
