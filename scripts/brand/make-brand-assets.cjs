// Regenerates the raster brand assets that are DERIVED from the supplied official artwork (never hand-drawn):
//   src/app/favicon.ico, src/app/icon.svg, src/app/apple-icon.png   from the circuit symbol (public/brand/enginious-mark.svg)
//   public/brand/enginious-share.png (1200 x 630)                   the supplied Primary (stacked) logo, dark version, high resolution, unmodified,
//                                                                   centred on the site's obsidian background with a soft glow behind it (kit slide 7: "place a glow behind the object")
// Needs the supplied file "Primary enginious(Dark Theme).png" (High Res) at $PRIMARY_DARK_HR; it is not kept in the repository (docs/brand.md).
//   PRIMARY_DARK_HR=/path/to/file.png node scripts/brand/make-brand-assets.cjs
const sharp = require("sharp"); const fs = require("fs"); const path = require("path");
const ROOT = path.join(__dirname, "../.."); const BG = { r: 2, g: 7, b: 11, alpha: 1 };
const mark = fs.readFileSync(path.join(ROOT, "public/brand/enginious-mark.svg"));
// ICO container holding PNG images (supported by every current browser)
const ico = (pngs) => { const head = Buffer.alloc(6 + 16 * pngs.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4); let off = head.length;
  pngs.forEach(({ size, buf }, i) => { const o = 6 + 16 * i; head[o] = size === 256 ? 0 : size; head[o + 1] = head[o]; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(buf.length, o + 8); head.writeUInt32LE(off, o + 12); off += buf.length; });
  return Buffer.concat([head, ...pngs.map((p) => p.buf)]); };
// the symbol (146 x 104) centred in a square with clear space, transparent for the favicon, obsidian for the touch icon
const square = async (size, pad, bg) => { const inner = size - 2 * pad; const sym = await sharp(mark, { density: 600 }).resize({ width: inner, height: inner, fit: "inside" }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: bg } }).composite([{ input: sym, gravity: "centre" }]).png().toBuffer(); };
(async () => {
  const T = { r: 0, g: 0, b: 0, alpha: 0 };
  fs.writeFileSync(path.join(ROOT, "src/app/favicon.ico"), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, buf: await square(size, Math.max(1, Math.round(size * 0.04)), T) })))));
  fs.copyFileSync(path.join(ROOT, "public/brand/enginious-mark.svg"), path.join(ROOT, "src/app/icon.svg"));
  fs.writeFileSync(path.join(ROOT, "src/app/apple-icon.png"), await square(180, 30, BG));
  if (process.env.PRIMARY_DARK_HR) {
    const W = 1200, H = 630, h = 400; const logo = await sharp(process.env.PRIMARY_DARK_HR).resize({ height: h, kernel: "lanczos3" }).toBuffer(); const m = await sharp(logo).metadata();
    const glow = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="g" cx="50%" cy="46%" r="55%"><stop offset="0" stop-color="#27cdd8" stop-opacity="0.22"/><stop offset="0.55" stop-color="#26798d" stop-opacity="0.08"/><stop offset="1" stop-color="#02070b" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/></svg>`);
    fs.writeFileSync(path.join(ROOT, "public/brand/enginious-share.png"), await sharp({ create: { width: W, height: H, channels: 4, background: BG } }).composite([{ input: glow }, { input: logo, left: Math.round((W - m.width) / 2), top: Math.round((H - m.height) / 2) }]).png({ compressionLevel: 9 }).toBuffer());
  }
  console.log("brand assets written");
})();
