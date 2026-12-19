// High-density logo evidence: the official PNG (392x64, the only raster supplied for the horizontal logo) against the SVG converted from the
// supplied EPS, both at the header size (30 px high) and at 1x, 2x, 3x device pixel ratio, on the dark and light surfaces. Writes side-by-side
// images and a metric table: share of "soft" edge pixels (alpha strictly between 15% and 85%) and the pixel difference between the SVG at 3x
// (reduced to the PNG's own size) and the official PNG. Local files only. OUT=dir node scripts/test/logo-density.cjs
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const ROOT = path.join(__dirname, "../.."), OUT = process.env.OUT || "/var/tmp/ev2/logo"; fs.mkdirSync(OUT, { recursive: true });
const SRC = process.env.SUPPLIED || "/tmp/bk/h/Horizontal"; const png = { dark: `${SRC}/Dark Theme/Horizontal Enginious (Dark theme).png`, light: `${SRC}/Light Theme/Horizontal Enginious (Light theme).png` };
const svg = (t) => path.join(ROOT, `public/brand/enginious-horizontal-${t}.svg`);
(async () => {
  const b = await chromium.launch(); const rows = [];
  for (const t of ["dark", "light"]) {
    const bg = t === "dark" ? "#050b0e" : "#ffffff"; const asB64 = (f) => fs.readFileSync(f).toString("base64");
    for (const dpr of [1, 2, 3]) {
      const c = await b.newContext({ viewport: { width: 520, height: 150 }, deviceScaleFactor: dpr }); const p = await c.newPage();
      await p.setContent(`<body style="margin:0;background:${bg};display:grid;gap:16px;padding:16px"><div style="font:11px sans-serif;color:#888">official PNG, 30 px high, ${dpr}x</div><img id=a src="data:image/png;base64,${asB64(png[t])}" style="height:30px;width:auto;display:block"><div style="font:11px sans-serif;color:#888">SVG from EPS, 30 px high, ${dpr}x</div><img id=b src="data:image/svg+xml;base64,${asB64(svg(t))}" style="height:30px;width:auto;display:block"></body>`);
      await p.waitForFunction(() => [...document.images].every((i) => i.complete)); await p.screenshot({ path: `${OUT}/${t}-${dpr}x-png-vs-svg.png` });
      await p.setContent(`<body style="margin:0;background:transparent"><img id=a style="height:30px;display:block" src="data:image/png;base64,${asB64(png[t])}"><img id=b style="height:30px;display:block" src="data:image/svg+xml;base64,${asB64(svg(t))}"></body>`);
      const m = await p.evaluate(async () => { const soft = (img) => { const w = Math.round(img.getBoundingClientRect().width * devicePixelRatio), h = Math.round(img.getBoundingClientRect().height * devicePixelRatio); const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.drawImage(img, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; let s = 0, n = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] > 0) { n++; if (d[i] > 38 && d[i] < 217) s++; } } return { w, h, soft: +(100 * s / n).toFixed(2) }; }; return { png: soft(document.getElementById("a")), svg: soft(document.getElementById("b")) }; });
      rows.push({ surface: t, dpr, ...m }); await c.close();
    }
    // SVG rendered at 3x its natural size, reduced to the PNG's pixel grid, against the PNG (premultiplied over the surface colour)
    const c = await b.newContext({ viewport: { width: 400, height: 100 } }); const p = await c.newPage(); await p.goto("about:blank");
    const diff = await p.evaluate(async ({ P, S, bg }) => { const L = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = s; }); const [a, s] = await Promise.all([L("data:image/png;base64," + P), L("data:image/svg+xml;base64," + S)]);
      const W = a.naturalWidth, H = a.naturalHeight; const draw = (img, k) => { const big = document.createElement("canvas"); big.width = W * k; big.height = H * k; const g = big.getContext("2d"); g.drawImage(img, 0, 0, W * k, H * k); const c = document.createElement("canvas"); c.width = W; c.height = H; const g2 = c.getContext("2d"); g2.fillStyle = bg; g2.fillRect(0, 0, W, H); g2.drawImage(big, 0, 0, W, H); return g2.getImageData(0, 0, W, H).data; };
      const A = draw(a, 1), B = draw(s, 3); let bad = 0, sum = 0; for (let i = 0; i < A.length; i += 4) { const m = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); sum += m; if (m > 64) bad++; } return { px: W * H, badPct: +(100 * bad / (W * H)).toFixed(3), meanDiff: +(sum / (W * H)).toFixed(3) }; }, { P: asB64(png[t]), S: asB64(svg(t)), bg });
    rows.push({ surface: t, compare3xToPng: diff }); await c.close();
  }
  await b.close(); fs.writeFileSync(`${OUT}/logo-density.json`, JSON.stringify(rows, null, 1)); console.log(JSON.stringify(rows));
})();
