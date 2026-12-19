# Brand: colour, typography and logo (official, Brand Kit 03.1)

Approved post-freeze enhancement 02 (December 2026): **Brand alignment, official logo integration and self-hosted typography.** It aligns the public website with *Enginious Brand Kit 03.1* without redesigning it. Source of truth for every value below: the kit (slides 3 to 8, 32) and the supplied *Horizontal* and *Primary* logo packages.

## 1. Colour tokens

All tokens live in one block, `BRAND TOKENS`, at the top of `src/app/globals.css`. Components use the **semantic** tokens; the raw palette is only referenced inside that block.

| Usage | Primary | Secondary |
|---|---|---|
| Dark backgrounds (the site's default) | `#27CDD8` cyan | `#26798D` muted teal |
| Light backgrounds (`[data-surface="light"]`) | `#1D5D6C` deep teal | `#20A7B0` teal |

Raw palette (kit slide 6): `--palette-cyan`, `--palette-muted-teal`, `--palette-deep-teal`, `--palette-teal`, `--palette-ink #071D24`, `--palette-titanium #B8CDD2`, `--palette-mist #EAF3F4`. Two further values are the site's own and are kept: `--palette-neon #46E9F3` (illumination colour: glow, lines, light effects) and `--palette-cyan-soft #3DD2DC` (the symbol colour in the dark horizontal logo).

| Role | Tokens |
|---|---|
| Primary / secondary brand | `--brand`, `--brand-secondary` (`--brand-deep` is the old name, same value), `--brand-light` |
| Interactive accent, hover, active | `--accent`, `--accent-hover`, `--accent-active` |
| Focus indicator | `--focus-ring`, `--focus-ring-width`, `--focus-ring-offset`, `--focus-halo` (form fields) |
| Borders | `--border`, `--border-strong`, `--border-hover` (and the older `--line`, `--line-strong`) |
| Neon illumination | `--neon`, `--neon-soft`, `--neon-dim`, `--glow-brand`, `--glow-brand-strong` |
| Gradients | `--grad-card`, `--grad-brand-line`, `--grad-deep-fade` |
| Backgrounds and surfaces | `--bg`, `--bg-2`, `--surface`, `--surface-2`, `--surface-raised` |
| Text | `--text`, `--text-secondary` (titanium), `--text-muted`, `--on-brand` (ink on a cyan fill) |
| Opacity variations | channel tokens `--brand-rgb`, `--neon-rgb`, `--brand-secondary-rgb`, `--obsidian-rgb`: write `rgb(var(--brand-rgb) / 0.2)`, never a new literal |

**Rules.** No brand colour literal outside the token block in public CSS (`src/lib/brand.test.ts` enforces it). Use the secondary colours for fills, borders, lines and glow, **never as text colour**: the kit warns that teal on white is 2.91:1 and muted teal is dark-logo detail (the test enforces this too). Functional colours (`--warn`; admin `--a-ok`, `--a-warn`, `--a-bad`, `--a-info`) are not brand colours and were not touched. Client logos, photographs, video and externally supplied artwork are never recoloured. The admin area keeps its own `--a-*` tokens (outside this task's scope: the public website).

What changed visually: nothing the visitor would call a recolour. The site was already built on `#27CDD8`, `#26798D` and the neon cyan; this work gave them names, replaced ~270 repeated `rgba(...)` literals with opacity variations of the tokens (identical rendered colour), and moved four values to the kit: button text on cyan `#00181B` to ink `#071D24`; lede and supporting text `#B9CDD2` to titanium `#B8CDD2`; the tag-list "#" mark from muted teal to the muted text colour; the focus ring now reads from `--focus-ring`.

Contrast (WCAG AA, computed in `brand.test.ts`): cyan on obsidian 10.42:1, titanium on obsidian 12.24:1, body text 17.89:1, muted text 7.91:1, ink on cyan 8.93:1 (kit: cyan on ink 8.93), ink on neon 11.74:1, deep teal on white 7.41:1 (kit: 7.41), white on deep teal 7.41:1, ink on mist 15.39:1. For the record, the secondary colours fail as text, which is why they are fills and lines only: muted teal on obsidian is 4.05:1, teal on white 2.91:1 (kit: 2.91).

Adopted for three scoped uses only (owner-authorised, hero kit, 19 December 2026): *Champagne #EBC58D* (`--champagne`, `--champagne-rgb`) is a SINGLE focal cue per composition on dark: the selected place on the Global presence map, the active offering marker on /solutions, and "Sensors & control" in the /company exploded-table callouts. Selected and active states also differ by shape (ring and outline, filled circle, label), never colour alone. *Bronze #865521* (`--palette-bronze`) exists as a token for metallic finishes only; it is not used for text or fills in the interface (the bronze in the supplied renders is part of the artwork). Neither colour is used for body copy, buttons or links.

## 2. Typography

| Element | Typeface | Weight |
|---|---|---|
| Hero headline (`h1`) | Montserrat | 800 |
| Headings `h2`, `h3` | Montserrat | 700 |
| Section and card titles, buttons | Montserrat | 600 |
| Subheadings, navigation | Montserrat | 500 |
| Body text, captions | Montserrat | 400 (labels 500) |
| Small technical labels, counters, references | Geist Mono (kept) | 400 to 600 |

Montserrat replaces Sora (display) and Geist (body). Geist Mono stays because the small uppercase labels are part of the site's technical look; it is open-licensed and now self-hosted. Montserrat is wider than the faces it replaced, so the hero lede measure was reduced from 62ch to 54ch (the same line length in pixels), and the header was tightened slightly (see 4); font sizes are unchanged.

**Besan** is the logo's typeface. It is **not** a website font: the supplied demo is not embedded and the name in the logo is the supplied artwork. **"GE SS Two"** (Arabic, licensed) is named in the kit and was not supplied: not included.

### Self-hosting
* Files, sources, licences and the exact subsetting commands: `src/fonts/README.md`. Loaded with `next/font/local` in `src/fonts/index.ts`; nothing is fetched from Google or any CDN at build time or in the browser.
* Variable WOFF2, weight axis only, Latin and Latin Extended as separate faces with `unicode-range` (Polish, Czech, Hungarian, Romanian, Turkish, Baltic and more are covered; tested). A page of plain English downloads one Montserrat file (37 KB); a page with "Poznań" also downloads the Latin Extended file (40 KB).
* `font-display: swap` (text is never invisible) with a per-weight metric-matched Arial fallback (`Montserrat Fallback` in `globals.css`; Arial Bold from weight 600, sizes measured against Montserrat at each weight so headings do not re-wrap when the font arrives); only the Montserrat Latin file is preloaded.
* **Arabic later:** `src/fonts/README.md`, "Arabic later". Nothing Arabic is implemented.
* The earlier production deployment that failed during Google Font processing (and passed on redeploy) cannot recur from this cause: `next build` was run with no network at all (`unshare -rn`, no cache) and passes.

* **No layout shift when the font arrives.** `Montserrat Fallback` (in `globals.css`) is metric-matched per weight, and measures use `calc(N * var(--ch-h1|--ch-h2|--ch-body))` instead of the `ch` unit (the width of "0" is 9% narrower in the fallback, which re-wrapped headings). Phone CLS under 4x CPU and 1.6 Mbps: Europe 0.198 (main) to 0.000, Work 0.2058 at 360 px (main) to 0.000; a 64-state sweep of 16 templates at 320/360/390/430 px has a worst case of 0.061 (main: 0.250). Details in `src/fonts/README.md`.

## 3. Logo

Official artwork, used unmodified. The header and footer logos are **vector SVG converted from the supplied EPS files**, in which the name and the tagline are already outlined (the four EPS files contain only `moveto/lineto/curveto/closepath` paths, fills and colours: no font, no text, no transform; checked by `src/lib/brand.test.ts`).

| Placement | Asset |
|---|---|
| Header, desktop and wide phones | `public/brand/enginious-horizontal-dark.svg` (391.213 x 63.018, 31 paths, shown 30 px high = 186 px wide; kit minimum 180 px) |
| Header, narrow bar (under 21.78rem, about a phone under 380 px, or enlarged text) | `public/brand/enginious-mark.svg` (the circuit symbol alone, the 4 symbol paths of the same EPS, 32 px high; kit minimum 32 px) |
| Footer | the dark horizontal SVG |
| Light surfaces | `enginious-horizontal-light.svg`, `enginious-mark-light.svg` (`<Logo surface="light">`); no light surface exists on the public site today |
| Favicon | `src/app/favicon.ico` + `src/app/icon.svg` (symbol), `src/app/apple-icon.png` (symbol on obsidian, 180 px) |
| Social sharing | `public/brand/enginious-share.png`, 1200 x 630: the supplied Primary (stacked) dark logo, high resolution, centred on the obsidian background with a soft glow |
| Structured data (JSON-LD `logo`) | `enginious-horizontal-light.png` (the supplied raster; crawlers handle PNG more reliably than SVG) |

* **How the SVGs are made:** `python3 scripts/brand/eps-to-svg.py in.eps out.svg [--symbol 100]` copies every coordinate verbatim from the EPS (only the y axis is flipped, because PostScript counts from the bottom), writes the exact artwork box as the viewBox, and maps the EPS colours to hex (`#26798d #27cdd8 #3dd2dc` dark; `#1d5d6c #20a7b0` light). The sources are kept in `docs/brand-source/eps/`; `brand.test.ts` regenerates the four SVGs from them and fails on any difference, so a hand edit cannot slip in. Nothing is redrawn or approximated.
* **Verification against the supplied PNGs** (headless Chromium, `scripts/test/logo-density.cjs`): the stacked Primary dark SVG against the supplied 906 x 594 high-resolution PNG differs in 0.002% of pixels (mean difference 0.25 of 255); the horizontal dark / light SVGs against the supplied 392 x 64 PNGs differ in 0.020% / 0.028% of pixels (anti-aliasing only). The supplied horizontal PNG is the artwork scaled to fill its 392 x 64 canvas, about 1.6% taller than the EPS proportions (391.213 x 63.018); the SVG keeps the EPS proportions. At 30 px high on 1x, 2x and 3x screens, the share of soft (half-transparent) edge pixels falls from 48 / 32 / 32% (PNG) to 43 / 26 / 19% (SVG, light and dark alike).
* **The supplied SVGs still cannot be deployed**: the name is a live `<text>` in BESAN. They are kept, unserved, in `docs/brand-source/supplied/`.
* The artwork is never stretched, cropped or approximated by HTML text. Only the height is set; the width follows. Clear space (half the symbol's height) is measured by `scripts/test/brand-e2e.cjs` at 12 widths.
* Accessible name: the link is "Enginious home" and goes to `/`; the images are decorative.
* Do not change the client logo display manager (PR #24); it is untouched.

### Remaining artwork requirements (owner)
None blocking. Decided on 19 December 2026: a white logo version is not required now; Champagne `#EBC58D` and Bronze `#865521` stay unused. Optional: the brand team may supply an official standalone symbol file; the symbol used is the four symbol paths of the supplied horizontal EPS.
