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

Not adopted: *Champagne #EBC58D* and *Bronze #865521* are marked "proposed secondary colours" in the kit. They are not used anywhere on the site and no token exists for them.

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

## 3. Logo

Supplied artwork, used unmodified:

| Placement | Asset |
|---|---|
| Header, desktop and wide phones | `public/brand/enginious-horizontal-dark.png` (392 x 64 transparent PNG, shown 30 px high = 184 px wide; kit minimum 180 px) |
| Header, narrow bar (under 21.78rem, about a phone under 380 px, or enlarged text) | `public/brand/enginious-mark.svg` (the circuit symbol alone, 32 px high; kit minimum 32 px) |
| Footer | the dark horizontal PNG |
| Light surfaces | `enginious-horizontal-light.png`, `enginious-mark-light.svg` (`<Logo surface="light">`); no light surface exists on the public site today |
| Favicon | `src/app/favicon.ico` + `src/app/icon.svg` (symbol), `src/app/apple-icon.png` (symbol on obsidian, 180 px) |
| Social sharing | `public/brand/enginious-share.png`, 1200 x 630: the supplied Primary (stacked) dark logo, high resolution, centred on the obsidian background with a soft glow |
| Structured data | `enginious-horizontal-light.png` (suitable on white) |

* **The supplied SVGs cannot be deployed.** In all four, the name (or the name and tagline) is a live `<text>` element in the font BESAN, which only renders with Besan installed. They are kept, unserved, in `docs/brand-source/supplied/`. The website uses the supplied PNGs and a symbol-only SVG made from the vector shapes of the official Primary SVG (the four circuit paths, nothing added, redrawn or recoloured; compared with the official PNG: 1.2% edge-pixel difference, which is anti-aliasing). `scripts/brand/make-brand-assets.cjs` regenerates the derived icon files.
* The artwork is never stretched, cropped or approximated by HTML text. Only the height is set; the width follows. Clear space (half the symbol's height) is measured by `scripts/test/brand-e2e.cjs` at 12 widths.
* Accessible name: the link is "Enginious home" and goes to `/`; the images are decorative.
* Do not change the client logo display manager (PR #24); it is untouched.

### Outstanding artwork requirements (owner)
1. **An outlined (text converted to curves) SVG** of the horizontal and stacked logos in both themes. It would give perfectly sharp rendering at any density. Until then the 392 px PNG is shown at 184 px wide: sharp at 2x displays, slightly soft at 3x.
2. **A standalone circuit-symbol file** from the brand team. The symbol used here is derived from the Primary SVG (see above); confirm it, or supply the official file and rerun the asset script.
3. **A white (all-white) logo version** (kit slides 3 and 29 mention it). Not needed by the site now.
