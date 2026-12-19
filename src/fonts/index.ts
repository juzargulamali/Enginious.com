import localFont from "next/font/local";

/**
 * Self-hosted fonts (see ./README.md). No font is fetched from Google or any CDN, at build time or in the browser.
 *
 * Each typeface is two @font-face rules with a unicode-range (Latin, Latin Extended), so a page only downloads the file whose
 * characters it uses. The `-ext` variable is listed FIRST in the stacks in globals.css: for a Latin character it has no glyph and the
 * browser moves on to the `latin` face; for "Ł" it loads `latin-ext`. Fallback metrics: next/font's generated fallback is off (it
 * is measured on the regular weight only); globals.css defines "Montserrat Fallback" per weight, sized so Arial (Bold from 600) takes the width
 * of Montserrat at that weight, so the text does not re-wrap when the real font arrives; `display: "swap"` means text is never invisible.
 * Only the Montserrat `latin` file is preloaded (every page paints it above the fold); the rest load on demand.
 *
 * next/font needs every option as a literal (no shared constants), so the two unicode-range strings are written out in full; they must stay
 * identical to the ranges in scripts/fonts/subset.sh (src/fonts/fonts.test.ts checks it).
 */

const montserrat = localFont({
  src: "./montserrat/Montserrat-Variable-latin.woff2",
  weight: "400 800", style: "normal", display: "swap", preload: true, adjustFontFallback: false,
  variable: "--font-montserrat", declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});
const montserratExt = localFont({
  src: "./montserrat/Montserrat-Variable-latin-ext.woff2",
  weight: "400 800", style: "normal", display: "swap", preload: false, adjustFontFallback: false,
  variable: "--font-montserrat-ext", declarations: [{ prop: "unicode-range", value: "U+0100-0130,U+0132-0151,U+0154-024F,U+02C7,U+02D8-02DB,U+02DD,U+1E9E,U+20A0-20AB,U+20AD-20BF" }],
});
const mono = localFont({
  src: "./geist-mono/GeistMono-Variable-latin.woff2",
  weight: "400 600", style: "normal", display: "swap", preload: false, adjustFontFallback: false,
  variable: "--font-mono-latin", declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});
const monoExt = localFont({
  src: "./geist-mono/GeistMono-Variable-latin-ext.woff2",
  weight: "400 600", style: "normal", display: "swap", preload: false, adjustFontFallback: false,
  variable: "--font-mono-ext", declarations: [{ prop: "unicode-range", value: "U+0100-0130,U+0132-0151,U+0154-024F,U+02C7,U+02D8-02DB,U+02DD,U+1E9E,U+20A0-20AB,U+20AD-20BF" }],
});

/** The class names that define the font variables on <html>. */
export const fontVariables = [montserrat, montserratExt, mono, monoExt].map((f) => f.variable).join(" ");
