// LOCAL LOGO FIXTURES for the Client Logo Display Manager (CMS preview, public showcase, browser tests).
// Every picture is original generic artwork drawn here, says "FIXTURE" on its face, and stands for no real client. They go through
// the real local admin upload and are assigned in the LOCAL test database only. No real logo is used or invented.
const sharp = require("sharp");
const sql = (q) => require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = (x, y, s, fill, txt, extra = "") => `<text x="${x}" y="${y}" text-anchor="middle" font-family="sans-serif" font-size="${s}" font-weight="700" fill="${fill}" ${extra}>${txt}</text>`;
const svg = (w, h, body, bg = "") => Buffer.from(`<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ""}${body}</svg>`);

// key, client slug it is assigned to (an existing starter client), display name, w, h, builder
const F = [
  { key: "square", slug: "american-hospital", w: 500, h: 500, art: svg(500, 500, `<rect x="40" y="40" width="420" height="420" rx="70" fill="#d1432b"/><path d="M130 330 L250 130 L370 330 Z" fill="#fff"/>${T(250, 410, 40, "#fff", "FIXTURE")}`) },
  { key: "portrait", slug: "sami", w: 300, h: 800, art: svg(300, 800, `<rect x="30" y="30" width="240" height="740" rx="30" fill="#1f4e8c"/><circle cx="150" cy="200" r="90" fill="#f2c14e"/><rect x="100" y="340" width="100" height="300" fill="#fff"/>${T(150, 720, 40, "#fff", "FIXTURE")}`) },
  { key: "landscape", slug: "mwan", w: 800, h: 300, art: svg(800, 300, `<rect x="20" y="20" width="760" height="260" rx="40" fill="#2a7f62"/><circle cx="150" cy="150" r="80" fill="#fff"/>${T(520, 175, 100, "#fff", "FIXTURE")}`) },
  { key: "wide", slug: "etihad", w: 1200, h: 150, art: svg(1200, 150, `<rect x="10" y="10" width="1180" height="130" rx="20" fill="#5a2d82"/>${T(600, 96, 46, "#fff", "FIXTURE WORDMARK EXTRA WIDE", 'letter-spacing="6"')}`) },
  { key: "circle", slug: "aramco", w: 600, h: 600, art: svg(600, 600, `<circle cx="300" cy="300" r="280" fill="#0e7490"/><circle cx="300" cy="300" r="200" fill="none" stroke="#fff" stroke-width="22"/>${T(300, 330, 70, "#fff", "FIXTURE")}`) },
  { key: "tall", slug: "aldar", w: 150, h: 1000, art: svg(150, 1000, `<rect x="15" y="15" width="120" height="970" rx="30" fill="#8a1c3c"/>${[0,1,2,3,4,5].map((i) => `<circle cx="75" cy="${140 + i * 150}" r="38" fill="#fff"/>`).join("")}`) },
  { key: "canvas", slug: "stc", w: 1000, h: 1000, art: svg(1000, 1000, `<rect x="150" y="400" width="700" height="200" rx="30" fill="#c2410c"/>${T(500, 535, 96, "#fff", "FIXTURE")}`) },
  { key: "white", slug: "riyadh-air", w: 800, h: 300, dark: true, art: svg(800, 300, `<rect x="20" y="20" width="760" height="260" rx="40" fill="none" stroke="#fff" stroke-width="14"/>${T(400, 190, 110, "#fff", "FIXTURE")}`) },
  { key: "black", slug: "visit-saudi", w: 800, h: 300, art: svg(800, 300, `<rect x="20" y="20" width="760" height="260" rx="40" fill="none" stroke="#111" stroke-width="14"/>${T(400, 190, 110, "#111", "FIXTURE")}`) },
  { key: "solidwhite", slug: "elm", w: 800, h: 300, art: svg(800, 300, `${T(400, 190, 120, "#7a1f1f", "FIXTURE")}<rect x="60" y="230" width="680" height="14" fill="#7a1f1f"/>`, "#ffffff") },
  { key: "semi", slug: "ejada", w: 800, h: 300, art: svg(800, 300, `<defs><radialGradient id="g"><stop offset="0" stop-color="#27cdd8" stop-opacity=".9"/><stop offset="1" stop-color="#27cdd8" stop-opacity="0"/></radialGradient></defs><ellipse cx="400" cy="150" rx="380" ry="130" fill="url(#g)"/>${T(400, 175, 110, "#0b3b44", "FIXTURE")}<line x1="120" y1="240" x2="680" y2="240" stroke="#0b3b44" stroke-width="2" opacity=".55"/>`) },
  { key: "lowres", slug: "rega", w: 100, h: 40, art: svg(100, 40, `<rect x="2" y="2" width="96" height="36" rx="8" fill="#374151"/>${T(50, 27, 18, "#fff", "FIXTURE")}`) },
  { key: "dualstd", slug: "tamkeen", w: 300, h: 800, dual: "dualdark", art: svg(300, 800, `<rect x="30" y="30" width="240" height="740" rx="30" fill="#7c2d12"/>${T(150, 420, 40, "#fff", "FIXTURE")}`) },
  { key: "dualdark", slug: null, w: 800, h: 300, art: svg(800, 300, `<rect x="20" y="20" width="760" height="260" rx="40" fill="none" stroke="#fff" stroke-width="12"/>${T(400, 185, 100, "#fff", "FIXTURE DARK")}`) },
];
const png = (f) => sharp(f.art).png().toBuffer();

async function upload(p, BASE, name, buffer, alt, mimeType = "image/png") {
  await p.goto(BASE + "/admin/media", { waitUntil: "load" });
  await p.selectOption("#up-kind", "logo"); await p.selectOption("#up-status", "concept"); await p.fill("#up-alt", alt);
  await p.locator("#up-file").setInputFiles({ name, mimeType, buffer });
  await p.getByRole("button", { name: "Upload", exact: true }).click();
  await Promise.race([p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 60000 }), p.locator(".adm-alert-error").first().waitFor({ timeout: 60000 })]).catch(() => {});
  await sleep(300);
  return /\/admin\/media\/[a-z0-9-]+$/.test(p.url()) ? p.url().split("/").pop() : null;
}
const merge = (type, slug, obj) => {
  const j = JSON.stringify(obj).replace(/'/g, "''");
  sql(`update content_items set draft = draft || '${j}'::jsonb where type='${type}' and slug='${slug}'`);
  sql(`update content_published set data = data || '${j}'::jsonb where type='${type}' and slug='${slug}'`);
};
/** Upload every fixture; returns { key: { id, refused } }. A refusal is reported, not hidden. */
async function uploadAll(p, BASE) {
  const out = {};
  for (const f of F) { const id = await upload(p, BASE, `fixture-${f.key}.png`, await png(f), `Fixture logo, ${f.key} (generic test artwork, not a real client)`); out[f.key] = { id, refused: id ? null : (await p.locator(".adm-alert-error").allInnerTexts()).join(" ") }; }
  return out;
}
/** Local fixture only: put the uploaded fixtures on existing starter clients (draft and live copy), name and logo permission recorded locally. */
function assign(ids) {
  for (const f of F) {
    const u = ids[f.key]; if (!f.slug || !u?.id) continue;
    const o = { logo: u.id, _display_approved: true, _logo_approved: true };
    if (f.dual && ids[f.dual]?.id) o.logo_dark = ids[f.dual].id;
    if (f.dark) { o.logo = u.id; }
    merge("client", f.slug, o);
  }
  sql("update content_items set draft = draft || '{\"_display_approved\":true}'::jsonb where type='client'");
}
/** An animated WebP whose artwork MOVES between frames: a box at the far left in frame 1 and at the far right in frame 2 (a measurement of the first frame alone would crop frame 2). */
async function animatedFixture() {
  const frame = (x) => sharp({ create: { width: 400, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: { create: { width: 100, height: 100, channels: 4, background: "#d1432b" } }, left: x, top: 50 }]).png().toBuffer();
  return sharp([await frame(10), await frame(290)], { join: { animated: true } }).webp({ delay: [600, 600], loop: 0 }).toBuffer();
}
module.exports = { F, png, upload, animatedFixture, uploadAll, assign, merge, sql, sleep };
