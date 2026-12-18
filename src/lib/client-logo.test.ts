import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FILL, GEOMETRY, assetKey, artSize, classify, defaultDisplay, logoVars, maxSizeFor, parseLogoDisplay, pickVariant, resolveLogo, type LogoDisplay } from "./client-logo";
import { cleanData, typeDef } from "./cms/schema";

const asset = { src: "https://x.test/storage/v1/object/public/media/images/aaa/img", width: 1000, height: 1000 };
const bounds = (over: Partial<{ key: string; w: number; h: number; x0: number; y0: number; x1: number; y1: number }> = {}) => ({ key: "images/aaa/img", w: 1000, h: 1000, x0: 0.15, y0: 0.4, x1: 0.85, y1: 0.6, ...over });
const disp = (over: Partial<LogoDisplay> = {}): LogoDisplay => ({ ...defaultDisplay(), ...over });

test("classification starting points", () => {
  assert.equal(classify(0.375), "portrait"); assert.equal(classify(0.79), "portrait"); assert.equal(classify(0.8), "square"); assert.equal(classify(1), "square"); assert.equal(classify(1.25), "square");
  assert.equal(classify(1.26), "landscape"); assert.equal(classify(2.67), "landscape"); assert.equal(classify(3.5), "landscape"); assert.equal(classify(3.51), "wide"); assert.equal(classify(8), "wide");
  assert.equal(classify(0), "landscape"); assert.equal(classify(NaN), "landscape"); // missing dimensions: the common shape, never a crash
});

test("settings that are all automatic are not stored; existing records without the field stay valid", () => {
  assert.equal(parseLogoDisplay(undefined).value, undefined);
  assert.equal(parseLogoDisplay({}).value, undefined);
  assert.equal(parseLogoDisplay({ main: { size: 100, format: "auto", bg: "auto" } }, true).value, undefined);
  assert.deepEqual(parseLogoDisplay({ main: { size: 100 } }, true).errors, []);
});

test("invalid settings are refused when saving and clamped when reading", () => {
  const strict = (raw: unknown) => parseLogoDisplay(raw, true).errors;
  assert.ok(strict({ main: { size: 200 } }).length); assert.ok(strict({ main: { size: 10 } }).length); assert.ok(strict({ main: { size: "big" } }).length);
  assert.ok(strict({ main: { pad: 99 } }).length); assert.ok(strict({ main: { pad: -1 } }).length);
  assert.ok(strict({ main: { format: "huge" } }).length); assert.ok(strict({ main: { h: "diagonal" } }).length); assert.ok(strict({ main: { trim: "maybe" } }).length);
  assert.ok(strict("javascript:alert(1)").length); assert.ok(strict([1, 2]).length);
  const lenient = parseLogoDisplay({ main: { size: 400, pad: 99 } }).value!;
  assert.equal(lenient.main.size, 150); assert.equal(lenient.main.pad, 24);
  assert.equal(parseLogoDisplay({ main: { size: 83 } }, true).value!.main.size, 85); // whole steps only
});

test("no author text can reach a style: only whitelisted words and bounded numbers survive", () => {
  const evil = { main: { bg: "red; background:url(//evil.test/x)", format: "<script>", h: "left;position:fixed", size: 120 }, injected: "x", bounds: { logo: { key: "<b>", w: 1, h: 1, x0: 0, y0: 0, x1: 1, y1: 1 } } };
  const out = parseLogoDisplay(evil, true);
  assert.ok(out.errors.length >= 3);
  const v = parseLogoDisplay(evil).value!;
  assert.equal(v.main.bg, "auto"); assert.equal(v.main.format, "auto"); assert.equal(v.main.h, "center");
  assert.ok(!("injected" in v)); assert.equal(v.bounds, undefined);
  const vals = Object.values(logoVars(resolveLogo(v, "logo", asset)));
  assert.ok(vals.every((x) => typeof x === "number" && Number.isFinite(x)));
});

test("measured visible areas must be sane and are tied to one file", () => {
  assert.ok(parseLogoDisplay({ main: {}, bounds: { logo: bounds({ x1: 1.5 }) } }, true).errors.length);
  assert.ok(parseLogoDisplay({ main: {}, bounds: { logo: bounds({ x0: 0.5, x1: 0.51 }) } }, true).errors.length); // a sliver is not a logo
  assert.ok(parseLogoDisplay({ main: {}, bounds: { logo: bounds({ w: 0 }) } }, true).errors.length);
  const ok = parseLogoDisplay({ main: {}, bounds: { logo: bounds() } }, true);
  assert.deepEqual(ok.errors, []); assert.equal(ok.value!.bounds!.logo!.key, "images/aaa/img");
});

test("automatic fitting uses the visible proportions; a replaced file never reuses old measurements", () => {
  const withB = disp({ bounds: { logo: bounds() } });
  const r = resolveLogo(withB, "logo", asset);
  assert.equal(r.trimmed, true); assert.equal(r.shape, "landscape"); // 700 x 200 inside a square canvas: 3.5, the top of landscape
  assert.ok(Math.abs(r.aspect - 3.5) < 0.01);
  assert.equal(classify(r.aspect), r.shape);
  // same address, replaced picture of other dimensions: ignored
  assert.equal(resolveLogo(withB, "logo", { ...asset, width: 1000, height: 800 }).trimNote, "stale");
  // other file entirely
  assert.equal(resolveLogo(withB, "logo", { ...asset, src: "https://x.test/storage/v1/object/public/media/images/bbb/img" }).trimmed, false);
  // trim off ignores bounds; "on" without a measurement says so and falls back to the whole picture
  assert.equal(resolveLogo(disp({ main: { ...defaultDisplay().main, trim: "off" }, bounds: { logo: bounds() } }), "logo", asset).trimmed, false);
  const on = resolveLogo(disp({ main: { ...defaultDisplay().main, trim: "on" } }), "logo", asset);
  assert.equal(on.trimmed, false); assert.equal(on.trimNote, "not-measured"); assert.equal(on.aspect, 1);
  // automatic does not trim a picture with only a thin empty border
  assert.equal(resolveLogo(disp({ bounds: { logo: bounds({ x0: 0.02, y0: 0.02, x1: 0.98, y1: 0.98 }) } }), "logo", asset).trimNote, "no-margin");
  // "on" does trim a thin border (the editor asked for it)
  assert.equal(resolveLogo(disp({ main: { ...defaultDisplay().main, trim: "on" }, bounds: { logo: bounds({ x0: 0.02, y0: 0.02, x1: 0.98, y1: 0.98 }) } }), "logo", asset).trimmed, true);
});

test("missing dimensions are handled", () => {
  const r = resolveLogo(undefined, "logo", undefined);
  assert.equal(r.shape, "landscape"); assert.ok(r.aspect > 0);
  const z = resolveLogo(undefined, "logo", { src: "x", width: 0, height: 0 });
  assert.equal(z.trimmed, false); assert.ok(Number.isFinite(z.aspect));
});

test("the size is limited to what fits and the limit is reported", () => {
  for (const s of ["portrait", "square", "landscape", "wide"] as const) assert.equal(maxSizeFor(s), Math.floor(100 / FILL[s]));
  const big = resolveLogo(disp({ main: { ...defaultDisplay().main, size: 150 } }), "logo", { ...asset, width: 300, height: 800 });
  assert.equal(big.shape, "portrait"); assert.equal(big.maxSize, 128); assert.equal(big.size, 128); assert.equal(big.limited, true);
  const ok = resolveLogo(disp({ main: { ...defaultDisplay().main, size: 120 } }), "logo", { ...asset, width: 800, height: 300 });
  assert.equal(ok.limited, false); assert.equal(ok.size, 120);
  const small = resolveLogo(disp({ main: { ...defaultDisplay().main, size: 50 } }), "logo", asset);
  assert.equal(small.size, 50);
});

test("artwork never exceeds its safe area at any size, padding or mode", () => {
  for (const mode of ["desktop", "tablet", "mobile"] as const) for (const shape of ["portrait", "square", "landscape", "wide"] as const) for (const aspect of [0.15, 0.375, 1, 2.67, 8, 20]) for (const size of [50, 100, 150]) for (const pad of [undefined, 0, 12, 24]) {
    const g = GEOMETRY[mode], p = (pad ?? 0) * g.scale, a = artSize(mode, shape, aspect, size, pad);
    assert.ok(a.w <= g.w[shape] - 2 * (g.inset + p) + 0.001 && a.h <= g.h - 2 * (g.inset + p) + 0.001, `${mode} ${shape} ${aspect} ${size} ${pad}`);
  }
});

test("the dark-background logo is shown unless a light backing needs the standard one", () => {
  assert.equal(pickVariant(undefined, true, true), "dark"); assert.equal(pickVariant(undefined, true, false), "logo"); assert.equal(pickVariant(undefined, false, true), "dark"); assert.equal(pickVariant(undefined, false, false), undefined);
  assert.equal(pickVariant(disp({ main: { ...defaultDisplay().main, bg: "white" } }), true, true), "logo");
  assert.equal(pickVariant(disp({ main: { ...defaultDisplay().main, bg: "light" } }), false, true), "dark"); // only a dark logo exists: it is still shown (the editor is warned)
  assert.equal(pickVariant(disp({ main: { ...defaultDisplay().main, bg: "dark" } }), true, true), "dark");
});

test("separate settings apply to the dark-background logo only while switched on, and are kept while off", () => {
  const dark = { ...defaultDisplay().main, size: 130 };
  const on = disp({ separate: true, dark }), off = disp({ separate: false, dark });
  assert.equal(resolveLogo(on, "dark", asset).settings.size, 130); assert.equal(resolveLogo(on, "logo", asset).settings.size, 100);
  assert.equal(resolveLogo(off, "dark", asset).settings.size, 100);
  assert.equal(parseLogoDisplay(off).value!.dark!.size, 130); // switching off deletes nothing
});

test("assetKey ties to the stored file, not the host", () => {
  assert.equal(assetKey("https://abc.supabase.co/storage/v1/object/public/media/images/u1/img"), "images/u1/img");
  assert.equal(assetKey("http://127.0.0.1:54321/storage/v1/object/public/media/images/u1/img"), "images/u1/img");
  assert.equal(assetKey("/photos/region-dubai"), "/photos/region-dubai");
});

test("client-logo.css and GEOMETRY / FILL say the same thing", () => {
  const css = readFileSync(new URL("../components/client-logo.css", import.meta.url), "utf8");
  for (const mode of ["desktop", "tablet", "mobile"] as const) {
    const rule = css.match(new RegExp(`\\.cl-stage\\[data-mode="${mode}"\\] \\.cl-node \\{([^}]*)\\}`))![1];
    const g = GEOMETRY[mode], n = (k: string) => Number(rule.match(new RegExp(`--${k}: ([0-9.]+)`))![1]);
    assert.equal(n("cl-h"), g.h, mode); assert.equal(n("cl-inset"), g.inset, mode); assert.equal(n("cl-scale"), g.scale, mode);
    for (const s of ["portrait", "square", "landscape", "wide"] as const) assert.equal(n(`cl-w-${s}`), g.w[s], `${mode} ${s}`);
  }
  // the responsive (media query) rules carry the same numbers as the attribute rules
  const q = (max: number) => css.match(new RegExp(`@media \\(max-width: ${max}px\\) \\{ \\.cl-node \\{([^}]*)\\}`))![1];
  assert.match(q(1024), new RegExp(`--cl-h: ${GEOMETRY.tablet.h}px`)); assert.match(q(1024), new RegExp(`--cl-w-wide: ${GEOMETRY.tablet.w.wide}px`));
  assert.match(q(760), new RegExp(`--cl-h: ${GEOMETRY.mobile.h}px`)); assert.match(q(760), new RegExp(`--cl-w-landscape: ${GEOMETRY.mobile.w.landscape}px`));
  for (const s of ["portrait", "square", "landscape", "wide"] as const) assert.match(css, new RegExp(`\\[data-fmt="${s}"\\] \\{ --fill: ${FILL[s]}; \\}`));
});

test("the schema stores logo display settings with the client and refuses bad ones", () => {
  const def = typeDef("client")!;
  assert.ok(def.fields.some((f) => f.key === "logo_display" && f.type === "logo_display"));
  const good = cleanData(def, { relationship: "unconfirmed", logo_display: { main: { size: 120, bg: "white" }, separate: false } });
  assert.deepEqual(good.errors, {}); assert.equal((good.data.logo_display as LogoDisplay).main.size, 120);
  const bad = cleanData(def, { logo_display: { main: { size: 999, bg: "pink" } } });
  assert.ok(bad.errors.logo_display);
  const none = cleanData(def, { relationship: "unconfirmed" });
  assert.ok(!("logo_display" in none.data)); assert.deepEqual(none.errors, {});
});
