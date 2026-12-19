# Self-hosted fonts

Nothing in the build or in the browser contacts Google Fonts or any font CDN. All fonts are committed here and loaded with `next/font/local` from `src/fonts/index.ts`.

| Font | Used for | Source | Licence | Files (variable, subset) |
|---|---|---|---|---|
| **Montserrat** | All headings, body text, navigation, buttons (the brand typeface, kit slide 5) | Official repository <https://github.com/JulietaUla/Montserrat>, `fonts/variable/Montserrat[wght].ttf`, commit `555facfb2a18c72c3c0380f0d9c0f060453a9058` (27 March 2026) | SIL Open Font License 1.1 (`montserrat/OFL.txt`) | `Montserrat-Variable-latin.woff2` (37 KB), `Montserrat-Variable-latin-ext.woff2` (40 KB); weight axis 400 to 800 |
| **Geist Mono** | Small technical labels, counters, references (the existing specialist typography, kept) | npm package `geist` 1.10.0 by Vercel, `dist/fonts/geist-mono/GeistMono-Variable.ttf` (<https://github.com/vercel/geist-font>) | SIL Open Font License 1.1 (`geist-mono/OFL.txt`) | `GeistMono-Variable-latin.woff2` (14 KB), `GeistMono-Variable-latin-ext.woff2` (8 KB); weight axis 400 to 600 |

**Not included, on purpose:** Besan (the logo typeface; only a demo was supplied and it must not be embedded; the logo is used as supplied artwork), "GE SS Two" (licensed Arabic face named in the kit, not supplied), italics (the site uses none), Geist Sans and Sora (removed in this change).

## Character coverage
`latin` = Basic Latin, Latin-1, general punctuation, euro, trademark, a few arrows. `latin-ext` = Latin Extended-A and B (Polish, Czech, Hungarian, Romanian, Turkish, Baltic and more) and currency symbols. Each is its own `@font-face` with a `unicode-range`, so a page of plain English downloads only the `latin` file; a page with "Poznań" or "Łódź" also downloads `latin-ext`. Polish is covered completely (tested in `src/fonts/fonts.test.ts`). Vietnamese, Cyrillic and Greek are not included.

## Maintenance
* To change a subset or update a font, edit and run `scripts/fonts/subset.sh` (needs `pip install fonttools brotli`), review the size change and commit the new WOFF2 files. The build never runs it.
* Keep the licence files next to the fonts. Do not add a font without an open licence that allows self-hosting and embedding.
* Arabic later: add a third `localFont` (a licensed or OFL Arabic face, e.g. Noto Sans Arabic) with `declarations: [{ prop: "unicode-range", value: "U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF" }]` and `preload: false`, put its variable in the `fontVariables` string in `index.ts`, and insert `var(--font-arabic)` into `--font-sans` and `--font-display` (`src/app/globals.css`, "FONT STACKS") before `system-ui`. Nothing else changes: per-glyph fallback picks it only for Arabic characters. Right-to-left layout (`dir="rtl"`, logical properties) is a separate piece of work and is not done.

## Fallback metrics (why `adjustFontFallback` is off)
`globals.css` defines `"Montserrat Fallback"`: one `@font-face` per weight (400, 500, 600, 700, 800) over local Arial (Arial Bold from 600; the metric-identical Liberation Sans and Arimo count as Arial on Linux and ChromeOS), with
`size-adjust` measured so the Arial text is as wide as Montserrat at that weight (400 112.36%, 500 112.54%, 600 109.92%, 700 110.14%,
800 111.20%; medians over the real texts of 18 public pages, except 800, which is the value that keeps every public h1 (16 pages x 4 phone widths) on the same number of lines before and after the swap, bar one 320 px case; ascent/descent overrides are Montserrat's 96.8% / 25.1% divided by it). next/font's generated fallback measures the regular
weight only, so 800-weight headings were about 5% narrower in the fallback and re-wrapped when Montserrat loaded (a 37 px layout shift on the Europe
page). To re-measure after changing the font files: load the latin file with `FontFace` in Chromium, compare `measureText` widths of the site's real headings, buttons and paragraphs against `Arial`/`bold Arial` at 40 px, and update the five values.

### Measures in `ch` (why there is no `ch` unit in public CSS)
`ch` is the width of "0" in the font in use: 0.685em in Montserrat 800 but 0.624em in the fallback. A heading limited to `16ch` was 9% narrower while the
fallback was showing, so it wrapped one way and then re-wrapped when Montserrat arrived (this, not the letter widths, was most of the Europe / Work shifts).
Use `calc(N * var(--ch-h1|--ch-h2|--ch-body))` (Montserrat's own "0" width at 800 / 700 / 400); `src/lib/brand.test.ts` fails on a bare `ch`.
