// PR #32 review: interaction matrix for the Enhancement 05 controls on the LOCAL stand-in (starter content, no fixtures needed).
//   widths 320..1920, normal and 200% text, keyboard, touch, reduced motion, focus return. Counts are printed so expected = completed.
const { chromium } = require("playwright");
const BASE = process.argv.find((a) => /^https?:/.test(a)) || "http://localhost:3300";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, states = 0;
const ok = (n, c, x = "") => { if (c) { pass++; } else { fail++; console.log("  FAIL " + n + (x ? "  -> " + x : "")); } };
const WIDTHS = [320, 360, 390, 768, 1024, 1440, 1920];
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  for (const w of WIDTHS) for (const text of [100, 200]) for (const mode of ["pointer", "touch", "reduced-motion"]) {
    states++; const tag = `${w}px text ${text}% ${mode}`;
    const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 800 : 900 }, hasTouch: mode === "touch", isMobile: mode === "touch" && w < 800, reducedMotion: mode === "reduced-motion" ? "reduce" : "no-preference" });
    const p = await ctx.newPage();
    if (text !== 100) await p.addInitScript((t) => document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = `html{font-size:${t}% !important}`; document.head.appendChild(s); }), text);
    await p.goto(BASE + "/", { waitUntil: "load" }); await sleep(500);
    const act = async (loc) => (mode === "touch" ? loc.tap() : loc.click());
    // ---- showroom: one exhibit at a time, labelled controls, product choice
    await p.locator("#technology").scrollIntoViewIfNeeded(); await sleep(700);
    const shown = () => p.locator("#technology .sr-ex").evaluateAll((x) => x.filter((e) => { const c = getComputedStyle(e); return c.visibility !== "hidden" && Number(c.opacity) > 0.5; }).length);
    const title = () => p.locator("#technology .sr-lbl").evaluateAll((x) => x.filter((e) => { const c = getComputedStyle(e.closest(".sr-ex")); return c.visibility !== "hidden" && Number(c.opacity) > 0.5; }).map((e) => e.textContent).join("|"));
    ok(`${tag}: one exhibit visible`, (await shown()) === 1, String(await shown()));
    const t0 = await title(); await act(p.getByRole("button", { name: "Next exhibit" })); await sleep(mode === "reduced-motion" ? 150 : 700); const t1 = await title();
    await act(p.getByRole("button", { name: "Previous exhibit" })); await sleep(mode === "reduced-motion" ? 150 : 700); const t2 = await title();
    ok(`${tag}: Next then Previous move the exhibit and come back`, t0 !== t1 && t2 === t0, [t0, t1, t2].join(" / "));
    await p.getByLabel("Choose a technology").selectOption({ index: 3 }); await sleep(mode === "reduced-motion" ? 150 : 700);
    ok(`${tag}: the product choice shows another exhibit, still one`, (await title()) !== t0 && (await shown()) === 1);
    if (mode === "reduced-motion") ok(`${tag}: no exhibit transition under reduced motion`, await p.locator("#technology .sr-ex").first().evaluate((e) => (getComputedStyle(e).transitionProperty === "none" || parseFloat(getComputedStyle(e).transitionDuration) < 0.01)));
    if (mode === "pointer") { // keyboard: the controls are reachable by Tab and work with Enter
      await p.getByRole("button", { name: "Previous exhibit" }).focus(); await p.keyboard.press("Tab"); await p.keyboard.press("Tab");
      const f = await p.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName);
      ok(`${tag}: Tab reaches the next control from Previous`, !!f, String(f));
      await p.getByRole("button", { name: "Next exhibit" }).focus(); const before = await title(); await p.keyboard.press("Enter"); await sleep(700);
      ok(`${tag}: Enter on Next moves the exhibit`, (await title()) !== before);
    }
    // ---- people preview
    await p.locator("#people").scrollIntoViewIfNeeded(); await sleep(400);
    ok(`${tag}: people preview links to the full team`, (await p.locator("#people [data-team-link]").getAttribute("href")) === "/company/team" && (await p.locator("#people .tg-chips").count()) === 0);
    ok(`${tag}: no sideways scroll on Home`, await p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1));
    // ---- Contact: one office choice by keyboard/touch, destination summary follows
    await p.goto(BASE + "/contact", { waitUntil: "load" }); await sleep(500);
    const dest = () => p.locator("[data-destination-summary]").getAttribute("data-destination-summary");
    await act(p.locator("label", { has: p.locator("input[name=region][value=europe]") })); await sleep(250);
    ok(`${tag}: choosing Europe updates the destination summary`, (await dest()) === "europe");
    if (mode === "pointer") { await p.locator("input[name=region][value=europe]").focus(); await p.keyboard.press("ArrowLeft"); await sleep(200); ok(`${tag}: arrow keys change the office and the summary follows`, (await dest()) !== "europe"); }
    ok(`${tag}: no second office control`, (await p.locator("select[name=region], select#dest").count()) === 0);
    // ---- header brief panel: open, Escape, focus returns
    const btn = p.locator(".bm-btn"); if (await btn.count()) { await btn.focus(); await p.keyboard.press("Enter"); await sleep(250); const open = (await p.locator("[data-brief-panel]").count()) === 1; await p.keyboard.press("Escape"); await sleep(200);
      ok(`${tag}: brief panel opens by keyboard, Escape closes it and focus returns to the button`, open && (await p.locator("[data-brief-panel]").count()) === 0 && (await p.evaluate(() => document.activeElement?.classList.contains("bm-btn")))); }
    await ctx.close();
  }
  await b.close();
  console.log(`\nstates: expected ${WIDTHS.length * 2 * 3}, completed ${states}; ${pass} passed, ${fail} failed`);
  process.exit(fail || states !== WIDTHS.length * 6 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
