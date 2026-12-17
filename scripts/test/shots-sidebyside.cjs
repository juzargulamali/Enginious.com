// Pairs the pictures that responsive-shots.cjs saved for two builds (LABEL=before and LABEL=after) into one side-by-side picture per area and state.
//   node scripts/test/shots-sidebyside.cjs <folder>
const sharp = require("sharp"); const fs = require("fs"); const dir = process.argv[2];
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
(async () => {
  const before = fs.readdirSync(dir).filter((f) => f.endsWith("--before.png")); let n = 0; fs.mkdirSync(dir + "/pairs", { recursive: true });
  for (const f of before) {
    const g = f.replace("--before.png", "--after.png"); if (!fs.existsSync(`${dir}/${g}`)) continue;
    const [a, b] = [await sharp(`${dir}/${f}`).metadata(), await sharp(`${dir}/${g}`).metadata()]; const W = a.width + b.width + 30, H = Math.max(a.height, b.height) + 50;
    const label = Buffer.from(`<svg width="${W}" height="44" xmlns="http://www.w3.org/2000/svg"><text x="8" y="30" font-family="Arial" font-size="24" fill="#fff">BEFORE (unchanged main)   |   AFTER (final pass)   ${esc(f.replace("--before.png", ""))}</text></svg>`);
    await sharp({ create: { width: W, height: H, channels: 4, background: "#333" } }).composite([{ input: label, top: 0, left: 0 }, { input: `${dir}/${f}`, top: 50, left: 0 }, { input: `${dir}/${g}`, top: 50, left: a.width + 30 }]).png().toFile(`${dir}/pairs/${f.replace("--before.png", ".png")}`); n++;
  }
  console.log(`${n} side-by-side pictures in ${dir}/pairs`);
})().catch((e) => { console.error(e); process.exit(1); });
