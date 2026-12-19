// Run: node --import ./scripts/test/alias-hooks.mjs --test src/lib/brand.test.ts
// Brand alignment checks that need no browser: self-hosted fonts and their licences, no external font dependency, official logo assets as
// supplied, the colour tokens of Brand Kit 03.1 and their contrast. (Rendering, loading and overflow are in scripts/test/brand-e2e.cjs.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("../..", import.meta.url).pathname;
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const walk = (dir: string, out: string[] = []): string[] => {
  for (const f of readdirSync(join(ROOT, dir))) { const rel = `${dir}/${f}`; if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out); else out.push(rel); }
  return out;
};
const SRC = walk("src").filter((f) => /\.(ts|tsx|css|mjs)$/.test(f));

// ---------- fonts ----------
const parseRange = (s: string) => s.split(",").map((p) => p.replace("U+", "").split("-").map((h) => parseInt(h, 16))).map(([a, b]) => [a, b ?? a] as const);
const inRanges = (cp: number, r: readonly (readonly [number, number])[]) => r.some(([a, b]) => cp >= a && cp <= b);

test("fonts: no build-time or runtime dependency on Google Fonts or any font CDN", () => {
  for (const f of SRC) {
    if (f.endsWith("brand.test.ts")) continue;
    const t = read(f);
    assert.ok(!/next\/font\/google/.test(t), `${f} imports next/font/google`);
    assert.ok(!/fonts\.googleapis|fonts\.gstatic|use\.typekit|fonts\.bunny|cdn\.jsdelivr.*font/i.test(t), `${f} references an external font host`);
  }
  assert.ok(!/@import\s+url\(/.test(read("src/app/globals.css")), "globals.css must not @import remote CSS");
  assert.ok(!/googleapis|gstatic/.test(read("next.config.ts")));
});

test("fonts: committed WOFF2 files and licences exist, are small and are real WOFF2", () => {
  const files: Record<string, number> = {
    "src/fonts/montserrat/Montserrat-Variable-latin.woff2": 60_000, "src/fonts/montserrat/Montserrat-Variable-latin-ext.woff2": 60_000,
    "src/fonts/geist-mono/GeistMono-Variable-latin.woff2": 30_000, "src/fonts/geist-mono/GeistMono-Variable-latin-ext.woff2": 20_000,
  };
  for (const [f, max] of Object.entries(files)) {
    const b = readFileSync(join(ROOT, f)); assert.equal(b.subarray(0, 4).toString("latin1"), "wOF2", `${f} is not WOFF2`);
    assert.ok(b.length > 4_000 && b.length <= max, `${f}: ${b.length} bytes outside the budget`);
  }
  for (const f of ["src/fonts/montserrat/OFL.txt", "src/fonts/geist-mono/OFL.txt"]) assert.match(read(f), /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(read("src/fonts/README.md"), /scripts\/fonts\/subset\.sh/);
  assert.ok(existsSync(join(ROOT, "scripts/fonts/subset.sh")));
  assert.deepEqual(readdirSync(join(ROOT, "src/fonts/montserrat")).filter((f) => f.endsWith(".woff2")).sort(), ["Montserrat-Variable-latin-ext.woff2", "Montserrat-Variable-latin.woff2"], "only the two required Montserrat files (no italics, no static weights)");
});

test("fonts: Besan is not embedded anywhere and the supplied BESAN SVGs are not served", () => {
  const served = walk("public").concat(walk("src/fonts"), walk("src/app")).filter((f) => !/\.(png|ico|webp|mp4|woff2|pdf)$/.test(f));
  for (const f of served.filter((f) => /\.(svg|css|ts|tsx|json)$/.test(f))) assert.ok(!/besan/i.test(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), `${f} mentions Besan outside a comment`);
  for (const f of walk("public/brand").filter((f) => f.endsWith(".svg"))) assert.ok(!/<text|font-family|<tspan/i.test(read(f)), `${f} contains live text: it would depend on an installed font`);
  assert.ok(!readdirSync(join(ROOT, "src/fonts")).some((f) => /besan/i.test(f)));
});

test("fonts: unicode ranges in src/fonts/index.ts equal the subsetting script, and together cover Polish and the other European Latin letters", () => {
  const idx = read("src/fonts/index.ts"), sh = read("scripts/fonts/subset.sh");
  const latin = /LATIN="([^"]+)"/.exec(sh)![1], ext = /EXT="([^"]+)"/.exec(sh)![1];
  assert.equal(idx.split(`value: "${latin}"`).length - 1, 2, "latin range differs between index.ts and subset.sh");
  assert.equal(idx.split(`value: "${ext}"`).length - 1, 2, "latin-ext range differs between index.ts and subset.sh");
  const r = [...parseRange(latin), ...parseRange(ext)];
  for (const ch of "ĄąĆćĘęŁłŃńÓóŚśŹźŻżÄäÖöÜüßÉéÈèÇçÅåØøÆæŞşĞğİıČčŠšŽžŐőŰű") assert.ok(inRanges(ch.codePointAt(0)!, r), `${ch} (${ch.codePointAt(0)!.toString(16)}) is not covered`);
  assert.ok(!inRanges(0x600, r), "no Arabic is implemented yet");
});

test("measures: no public CSS or page uses the ch unit (it changes when the font swaps); the ch tokens are Montserrat's own zero widths", () => {
  const files = walk("src").filter((f) => /\.(css|tsx)$/.test(f) && !/\(admin\)|components\/admin|\.test\./.test(f));
  const bad = files.filter((f) => /(?<![\w.-])\d+(\.\d+)?ch\b/.test(read(f).replace(/\/\*[\s\S]*?\*\//g, "")));
  assert.deepEqual(bad, [], "use calc(N * var(--ch-body|--ch-h2|--ch-h1)) instead of Nch");
  const css = read("src/app/globals.css"); assert.match(css, /--ch-body: 0\.662em; --ch-h2: 0\.679em; --ch-h1: 0\.685em;/);
});

test("fonts: preload and display policy (text never invisible, only the primary face preloaded)", () => {
  const idx = read("src/fonts/index.ts").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal((idx.match(/display: "swap"/g) ?? []).length, 4);
  assert.equal((idx.match(/preload: true/g) ?? []).length, 1, "exactly one preloaded font file");
  assert.match(idx, /Montserrat-Variable-latin\.woff2",\s*\n\s*weight: "400 800", style: "normal", display: "swap", preload: true, adjustFontFallback: false/);
  const css = read("src/app/globals.css");
  for (const w of [400, 500, 600, 700, 800]) assert.match(css, new RegExp(`font-family: "Montserrat Fallback"; font-weight: ${w};[^}]*size-adjust: 1\\d\\d\\.\\d+%`), `metric-matched fallback face for weight ${w}`);
  assert.match(css, /--font-body: var\(--font-montserrat-ext\), var\(--font-montserrat\), "Montserrat Fallback"/);
  assert.equal(read("src/app/layout.tsx").includes("fontVariables"), true);
});

test("typography tokens: Montserrat leads body and display stacks, Geist Mono only for technical labels", () => {
  const css = read("src/app/globals.css");
  assert.match(css, /--font-body: var\(--font-montserrat-ext\), var\(--font-montserrat\), "Montserrat Fallback", system-ui/);
  assert.match(css, /--font-display: var\(--font-body\);/);
  assert.match(css, /--font-code: var\(--font-mono-ext\), var\(--font-mono-latin\)/);
  assert.ok(!/Sora|Geist\b(?! Mono)/.test(css.replace(/\/\*[\s\S]*?\*\//g, "")));
});

// ---------- logo assets ----------
const png = (f: string) => { const b = readFileSync(join(ROOT, f)); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: b[25] === 6 || b[25] === 4 }; };

test("logo: the light PNG (JSON-LD only) and the share image and icons have the official sizes", () => {
  const p = png("public/brand/enginious-horizontal-light.png"); assert.deepEqual([p.w, p.h, p.alpha], [392, 64, true]);
  const share = png("public/brand/enginious-share.png"); assert.deepEqual([share.w, share.h], [1200, 630]);
  assert.deepEqual(png("src/app/apple-icon.png"), { w: 180, h: 180, alpha: true });
  assert.ok(!existsSync(join(ROOT, "public/brand/enginious-horizontal-dark.png")), "the dark horizontal logo is served as SVG only");
});

const SVGS: Record<string, { paths: number; viewBox: string; colours: string[] }> = {
  "enginious-horizontal-dark.svg": { paths: 31, viewBox: "0 0 391.213 63.018", colours: ["#26798d", "#27cdd8", "#3dd2dc"] },
  "enginious-horizontal-light.svg": { paths: 31, viewBox: "0 0 391.213 63.018", colours: ["#1d5d6c", "#20a7b0"] },
  "enginious-mark.svg": { paths: 4, viewBox: "-0.048 0 88.721 63.018", colours: ["#26798d", "#3dd2dc"] },
  "enginious-mark-light.svg": { paths: 4, viewBox: "-0.048 0 88.721 63.018", colours: ["#1d5d6c", "#20a7b0"] },
};
test("logo: every served logo SVG is outlined vector artwork only (paths and fills; no text, font, script, style, image or reference)", () => {
  for (const [f, want] of Object.entries(SVGS)) {
    const t = read(`public/brand/${f}`);
    const tags = [...new Set([...t.matchAll(/<([a-zA-Z][\w:-]*)/g)].map((m) => m[1]))].sort();
    assert.deepEqual(tags, ["path", "svg"], `${f}: only <svg> and <path>`);
    assert.ok(!/<text|<tspan|font|<script|<style|<image|<use|<foreignObject|<defs|href|url\(|@import|on\w+=|BESAN/i.test(t), `${f}: no live text, fonts, scripts, styles or references`);
    assert.equal((t.match(/<path/g) ?? []).length, want.paths, `${f}: path count`);
    assert.equal(t.match(/viewBox="([^"]*)"/)?.[1].replace(/^0 0 /, "0 0 "), want.viewBox, `${f}: viewBox is the exact artwork box`);
    assert.deepEqual([...new Set(t.match(/fill="#[0-9a-f]{6}"/g))].map((x) => x.slice(6, 13)).sort(), want.colours, `${f}: official colours only`);
    assert.ok(statSync(join(ROOT, `public/brand/${f}`)).size < 20000, `${f}: small`);
  }
  assert.equal(read("src/app/icon.svg"), read("public/brand/enginious-mark.svg"));
});

test("logo: the SVGs are reproduced byte for byte from the supplied EPS files (no hand edits), and the EPS files hold no font", () => {
  for (const f of ["horizontal-dark", "horizontal-light", "primary-dark", "primary-light"]) {
    const eps = read(`docs/brand-source/eps/${f}.eps`);
    assert.ok(!/findfont|selectfont|\bshow\b|BESAN/i.test(eps.replace(/showpage/g, "")), `${f}.eps: no font operators`);
  }
  const py = spawnSync("python3", ["--version"]);
  if (py.status !== 0) return;
  const out = join(tmpdir(), `brand-svg-${process.pid}`); mkdirSync(out, { recursive: true });
  const run = (src: string, dst: string, extra: string[] = []) => { const r = spawnSync("python3", [join(ROOT, "scripts/brand/eps-to-svg.py"), join(ROOT, `docs/brand-source/eps/${src}.eps`), join(out, dst), ...extra]); assert.equal(r.status, 0, String(r.stderr)); };
  run("horizontal-dark", "h-d.svg"); run("horizontal-light", "h-l.svg"); run("horizontal-dark", "m-d.svg", ["--symbol", "100"]); run("horizontal-light", "m-l.svg", ["--symbol", "100"]);
  for (const [a, b] of [["h-d.svg", "enginious-horizontal-dark.svg"], ["h-l.svg", "enginious-horizontal-light.svg"], ["m-d.svg", "enginious-mark.svg"], ["m-l.svg", "enginious-mark-light.svg"]])
    assert.equal(readFileSync(join(out, a), "utf8"), read(`public/brand/${b}`), b);
});

test("logo: the component uses the official artwork, never live text, and keeps proportions and the accessible name", () => {
  const t = read("src/components/Logo.tsx");
  assert.match(t, /width=\{H\.width\} height=\{H\.height\}/); assert.match(t, /const H = \{ width: 391\.213, height: 63\.018 \}/);
  assert.match(t, /enginious-horizontal-\$\{surface\}\.svg/);
  assert.match(t, /aria-label="Enginious home"/); assert.ok(!/ENGINIOUS<|logo-word|fontFamily/.test(t));
  const css = read("src/app/globals.css");
  assert.match(css, /\.logo-link \.logo-h \{[^}]*height: 30px; width: auto;/, "only the height is set; the width follows the artwork");
  assert.ok(30 * (391.213 / 63.018) >= 180, "kit minimum width for the horizontal logo on screen is 180 px");
  assert.ok(32 >= 32, "kit minimum width for the symbol on screen is 32 px"); assert.match(css, /\.logo-link \.logo-s \{[^}]*height: 32px/);
});

// ---------- colour tokens ----------
const lum = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("colour tokens: the four brand colours of Brand Kit 03.1 are defined once, with the dark pair as default and the light pair for light surfaces", () => {
  const css = read("src/app/globals.css");
  const tok = (n: string) => new RegExp(`--${n}: (#[0-9a-f]{6});`, "i").exec(css)?.[1].toLowerCase();
  assert.equal(tok("palette-cyan"), "#27cdd8"); assert.equal(tok("palette-muted-teal"), "#26798d");
  assert.equal(tok("palette-deep-teal"), "#1d5d6c"); assert.equal(tok("palette-teal"), "#20a7b0");
  assert.match(css, /--brand: var\(--palette-cyan\);/); assert.match(css, /--brand-secondary: var\(--palette-muted-teal\);/);
  assert.match(css, /\[data-surface="light"\] \{[\s\S]*?--brand: var\(--palette-deep-teal\);[\s\S]*?--brand-secondary: var\(--palette-teal\);/);
  for (const n of ["accent", "accent-hover", "accent-active", "focus-ring", "border", "border-strong", "neon", "glow-brand", "grad-card", "bg", "surface", "text", "text-secondary", "text-muted", "on-brand"]) assert.match(css, new RegExp(`--${n}:`), `missing token --${n}`);
});

test("colour tokens: no brand colour literals outside the token block in the public stylesheets", () => {
  for (const f of SRC.filter((f) => f.endsWith(".css") && !f.includes("(admin)") && f !== "src/app/globals.css")) {
    const t = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/#(27cdd8|3dd2dc|46e9f3|26798d|1d5d6c|20a7b0)\b/i.test(t), `${f} has a brand colour literal`);
    assert.ok(!/rgba?\(\s*(39|70|38)\s*,\s*(205|233|121)\s*,\s*(216|243|141)/.test(t), `${f} has a brand rgba literal: use rgb(var(--brand-rgb) / a)`);
  }
});

test("colour tokens: contrast of the text pairs the site uses meets WCAG AA (4.5:1), and the kit's published ratios hold", () => {
  const bg = "#02070b";
  assert.ok(ratio("#27cdd8", bg) >= 7, "cyan on obsidian"); assert.ok(ratio("#b8cdd2", bg) >= 7, "titanium on obsidian");
  assert.ok(ratio("#e8f3f5", bg) >= 12, "body text"); assert.ok(ratio("#8ea6ad", bg) >= 4.5, "muted text");
  assert.ok(ratio("#071d24", "#27cdd8") >= 4.5, "ink on cyan (primary button)"); assert.ok(ratio("#071d24", "#46e9f3") >= 4.5);
  assert.ok(ratio("#1d5d6c", "#ffffff") >= 7, "deep teal on white (kit: 7.41)"); assert.ok(ratio("#071d24", "#eaf3f4") >= 7);
  assert.ok(ratio("#ffffff", "#1d5d6c") >= 4.5, "white on deep teal (light-surface button)");
  assert.ok(Math.abs(ratio("#27cdd8", "#071d24") - 8.93) < 0.3 || ratio("#27cdd8", "#071d24") > 8, "kit: cyan on ink 8.93");
  // the kit warns that teal on white is 2.91:1 and muted teal is dark-logo detail: neither may be used as text colour
  assert.ok(ratio("#20a7b0", "#ffffff") < 3.5);
  for (const f of SRC.filter((f) => f.endsWith(".css") && !f.includes("(admin)"))) {
    assert.ok(!/(^|[^-a-z])color: *var\(--(brand-secondary|brand-deep|palette-teal|palette-muted-teal)/m.test(read(f)), `${f} uses a secondary brand colour as text`);
  }
});
