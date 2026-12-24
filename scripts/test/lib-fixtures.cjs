// LOCAL VISUAL FIXTURES for review and browser tests. Every picture is generated here, says "FIXTURE" on its face, and is uploaded with the
// honest status "concept" (so the public page labels it "Illustrative image"). Nothing here is real Enginious content and nothing is ever
// sent to a hosted project: the pictures go through the local admin upload and are assigned by SQL in the local test database only.
const sharp = require("sharp");
const sql = (q) => require("child_process").execFileSync("psql", ["-h", "/var/tmp/pgtest", "-p", "54329", "-U", "postgres", "-d", "enginious_test", "-At", "-c", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const scene = (label, c1, c2, shape) => sharp(Buffer.from(`<svg width="1800" height="1200" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient><radialGradient id="l" cx="0.5" cy="0.2" r="0.7"><stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#l)"/><rect y="930" width="1800" height="270" fill="#000" opacity="0.35"/>${shape}<text x="60" y="110" font-family="sans-serif" font-size="54" font-weight="700" fill="#fff" opacity="0.92">FIXTURE · not a real photograph</text><text x="60" y="170" font-family="sans-serif" font-size="36" fill="#fff" opacity="0.8">${label}</text></svg>`)).jpeg({ quality: 82 }).toBuffer();
const cutout = (label, body) => sharp(Buffer.from(`<svg width="1200" height="1200" xmlns="http://www.w3.org/2000/svg">${body}<text x="600" y="1150" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="700" fill="#ffffff">FIXTURE · ${label}</text></svg>`)).png().toBuffer();
const cols = (n, w, gap, x0, fill) => Array.from({ length: n }, (_, i) => `<rect x="${x0 + i * (w + gap)}" y="330" width="${w}" height="640" rx="6" fill="${fill}" opacity="${0.55 + (i % 3) * 0.15}"/>`).join("");

const SCENES = [
  ["s1", "Exhibition stand, wide", "#06202a", "#0c6a7a", cols(9, 120, 30, 250, "#27cdd8")],
  ["s2", "Kinetic wall, front", "#0a1026", "#26798d", Array.from({ length: 40 }, (_, i) => `<rect x="${330 + (i % 10) * 116}" y="${300 + Math.floor(i / 10) * 150}" width="100" height="134" fill="#9fe9ee" opacity="${0.25 + ((i * 7) % 10) / 14}"/>`).join("")],
  ["s3", "Immersive room", "#12061f", "#1d5d6c", `<path d="M200 950 L500 420 L1300 420 L1600 950 Z" fill="#20a7b0" opacity="0.45"/><rect x="500" y="300" width="800" height="120" fill="#27cdd8" opacity="0.35"/>`],
  ["s4", "Visitors at a touch table", "#07171c", "#20a7b0", `<ellipse cx="900" cy="800" rx="520" ry="130" fill="#27cdd8" opacity="0.55"/>${[420, 700, 1080, 1360].map((x) => `<circle cx="${x}" cy="520" r="62" fill="#02070b" opacity="0.7"/><rect x="${x - 70}" y="590" width="140" height="260" rx="60" fill="#02070b" opacity="0.7"/>`).join("")}`],
  ["s5", "Roadshow truck, evening", "#1a0d06", "#26798d", `<rect x="300" y="480" width="1150" height="400" rx="14" fill="#0b2a33"/><rect x="360" y="530" width="760" height="260" fill="#27cdd8" opacity="0.6"/><circle cx="520" cy="900" r="70" fill="#02070b"/><circle cx="1250" cy="900" r="70" fill="#02070b"/>`],
  ["s6", "Stage with rotating screens", "#04121a", "#27cdd8", cols(5, 220, 40, 280, "#e9fbfc")],
];
const CUTS = [
  ["c1", "tower of rotating screens", Array.from({ length: 5 }, (_, i) => `<rect x="${380 + (i % 2) * 40}" y="${120 + i * 180}" width="400" height="160" rx="8" fill="#27cdd8" opacity="${0.6 + i * 0.08}"/>`).join("") + `<rect x="330" y="1020" width="540" height="40" rx="8" fill="#26798d"/>`],
  ["c2", "fan display", `<circle cx="600" cy="520" r="360" fill="none" stroke="#27cdd8" stroke-width="26"/>${[0, 60, 120].map((a) => `<rect x="570" y="170" width="60" height="700" rx="30" fill="#9fe9ee" opacity="0.8" transform="rotate(${a} 600 520)"/>`).join("")}<rect x="560" y="880" width="80" height="180" fill="#26798d"/>`],
  ["c3", "sliding screen on a rail", `<rect x="120" y="300" width="960" height="30" fill="#26798d"/><rect x="420" y="330" width="420" height="640" rx="10" fill="#27cdd8" opacity="0.85"/><rect x="120" y="970" width="960" height="30" fill="#26798d"/>`],
];

async function upload(p, BASE, name, mime, buffer, alt) {
  await p.goto(BASE + "/admin/media", { waitUntil: "load" });
  await p.selectOption("#up-kind", "scene"); await p.selectOption("#up-status", "concept"); await p.fill("#up-alt", alt);
  await p.locator("#up-file").setInputFiles({ name, mimeType: mime, buffer });
  await p.getByRole("button", { name: "Upload", exact: true }).click();
  await p.waitForURL(/\/admin\/media\/[a-z0-9-]+$/, { timeout: 60000 });
  await sleep(300);
  return p.url().split("/").pop();
}
const merge = (type, slug, obj) => {
  const j = JSON.stringify(obj).replace(/'/g, "''");
  sql(`update content_items set draft = draft || '${j}'::jsonb where type='${type}' and slug='${slug}'`);
  sql(`update content_published set data = data || '${j}'::jsonb where type='${type}' and slug='${slug}'`);
};

/**
 * Uploads the fixture pictures (as the signed-in administrator on page `p`) and assigns them to a few PUBLISHED local records.
 * Some records are deliberately left without pictures so the fallbacks stay visible. Returns the media ids.
 * The caller refreshes the public cache afterwards (publish any record in the admin, or restart the app).
 */
async function seedVisualFixtures(p, BASE) {
  const id = {};
  for (const [k, label, c1, c2, shape] of SCENES) id[k] = await upload(p, BASE, `fixture-${k}.jpg`, "image/jpeg", await scene(label, c1, c2, shape), `Fixture picture: ${label}`);
  for (const [k, label, body] of CUTS) id[k] = await upload(p, BASE, `fixture-${k}.png`, "image/png", await cutout(label, body), `Fixture cut-out: ${label}`);
  sql("update media_assets set published = true, visibility = 'public'");
  const gal = (...ks) => ks.map((k) => ({ image: id[k], caption: "Fixture caption" }));
  merge("project", "global-health-exhibition", { media: [id.s1, id.s2, id.s6], video_poster: id.s1 });
  merge("project", "dubai-air-show", { media: [id.s3, id.s4] });
  merge("project", "cityscape", { media: [id.s6, id.s1], video_poster: id.s6 });
  merge("project", "leap", { media: [id.s2] });
  merge("project", "fifa-arab-cup", { media: [id.s5, id.s4, id.s3] });
  merge("technology", "tri-helix", { media: [id.s6, id.s1], showcase_image: id.c1 });
  merge("technology", "kinetic-wall-ceiling", { media: [id.s2] });
  merge("technology", "immersive-room", { media: [id.s3, id.s4] });
  merge("technology", "holofan", { showcase_image: id.c2 });
  merge("technology", "sliding-screen", { showcase_image: id.c3 });
  void gal;
  return id;
}

// ---- Catalogue at real scale (Phase 4 correction pass). The hosted catalogue has about 62 technologies with mixed pictures: narrow portrait
// photographs, landscape photographs, transparent product pictures, an animated picture and many with none. This adds local-only records so
// the catalogue, the filters and the performance checks are judged on a list of that size and mix. Names and summaries are test text.
const portrait = (label, c1, c2) => sharp(Buffer.from(`<svg width="900" height="1500" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="900" height="1500" fill="url(#g)"/><rect x="300" y="260" width="300" height="900" rx="24" fill="#02070b" opacity="0.75"/><rect x="330" y="300" width="240" height="520" rx="10" fill="#27cdd8" opacity="0.8"/><circle cx="450" cy="1010" r="46" fill="#9fe9ee"/><rect x="220" y="1160" width="460" height="40" rx="10" fill="#02070b"/><text x="450" y="1400" text-anchor="middle" font-family="sans-serif" font-size="52" font-weight="700" fill="#ffffff">FIXTURE · ${label}</text></svg>`)).jpeg({ quality: 78 }).toBuffer();
const transparentWebp = (label, body) => sharp(Buffer.from(`<svg width="1000" height="1000" xmlns="http://www.w3.org/2000/svg">${body}<text x="500" y="960" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="700" fill="#ffffff">FIXTURE · ${label}</text></svg>`)).webp({ quality: 82 }).toBuffer();
const animated = async (label) => {
  const frame = (i) => sharp(Buffer.from(`<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><rect width="640" height="480" fill="#06202a"/><circle cx="${140 + i * 120}" cy="220" r="80" fill="#27cdd8"/><text x="320" y="430" text-anchor="middle" font-family="sans-serif" font-size="34" font-weight="700" fill="#ffffff">FIXTURE · ${label}</text></svg>`)).png().toBuffer();
  return sharp(await Promise.all([0, 1, 2, 3].map(frame)), { join: { animated: true } }).webp({ loop: 0, delay: [300, 300, 300, 300] }).toBuffer();
};
const SCALE_NAMES = ["360 Photobooth", "AI Caricature Artist", "AI Music Mixer", "Air Hockey Wall", "Balance Board Game", "Bubble Wall", "Colouring Wall", "Digital Graffiti", "Drone Light Frame", "Emotion Mirror", "Flip-Disc Wall", "Gesture Table", "Hologram Pyramid", "Infinity Tunnel Display", "Interactive Floor", "Kinetic Rings", "Laser Harp", "LED Cube", "Magic Mirror", "Mosaic Photo Wall", "Motion Racing Seat", "Object Recognition Table", "Pepper's Ghost Stage", "Projection Mapping", "Reaction Wall", "Rotating Totem", "Sand Table", "Scent Station", "Sketch Robot", "Slider Timeline", "Smart Podium", "Sound Shower", "Spin Wheel", "Transparent LED Film", "Vending Experience", "Video Booth", "Virtual Try-On", "Voice Wall", "Water Screen", "Wind Tunnel Game", "Word Cloud Wall", "Zoetrope Display"];
const SCALE_CATS = ["interactive", "ai", "ai", "interactive", "interactive", "kinetic", "interactive", "interactive", "kinetic", "ai", "kinetic", "interactive", "immersive", "immersive", "interactive", "kinetic", "interactive", "immersive", "ai", "interactive", "immersive", "interactive", "immersive", "immersive", "interactive", "kinetic", "interactive", "immersive", "robotics", "kinetic", "interactive", "immersive", "interactive", "immersive", "robotics", "ai", "ai", "ai", "immersive", "interactive", "interactive", "kinetic"];

/** Adds the 42 local-only technologies and the mixed pictures. Call after seedVisualFixtures (it reuses its landscape pictures). */
async function seedCatalogueScale(p, BASE, id) {
  id.p1 = await upload(p, BASE, "fixture-p1.jpg", "image/jpeg", await portrait("portrait photograph", "#0c3a45", "#02070b"), "Fixture picture: narrow portrait photograph");
  id.p2 = await upload(p, BASE, "fixture-p2.jpg", "image/jpeg", await portrait("portrait photograph 2", "#26144a", "#06202a"), "Fixture picture: second narrow portrait photograph");
  id.t1 = await upload(p, BASE, "fixture-t1.webp", "image/webp", await transparentWebp("transparent product", `<rect x="380" y="120" width="240" height="640" rx="26" fill="#27cdd8" opacity="0.9"/><rect x="300" y="760" width="400" height="60" rx="14" fill="#26798d"/>`), "Fixture cut-out: transparent product picture");
  id.t2 = await upload(p, BASE, "fixture-t2.webp", "image/webp", await transparentWebp("wide transparent product", `<rect x="80" y="420" width="840" height="300" rx="20" fill="#9fe9ee" opacity="0.85"/><rect x="140" y="720" width="60" height="120" fill="#26798d"/><rect x="800" y="720" width="60" height="120" fill="#26798d"/>`), "Fixture cut-out: wide transparent product picture");
  id.a1 = await upload(p, BASE, "fixture-a1.webp", "image/webp", await animated("animated picture"), "Fixture picture: animated picture");
  sql("update media_assets set published = true, visibility = 'public'");
  // which picture each new record gets, in a fixed cycle; "" = none (most of a real catalogue's fallbacks)
  const mix = [{ media: [id.p1] }, { media: [id.p2] }, {}, { media: [id.s4] }, {}, { showcase_image: id.t1 }, { media: [id.s3] }, {}, { media: [id.a1] }, { media: [id.p1] }, { showcase_image: id.t2 }, {}, { media: [id.s5] }, {}];
  SCALE_NAMES.forEach((name, i) => {
    const slug = "fx-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const data = JSON.stringify({ summary: `Test record for the local catalogue (${name}). Not Enginious content.`, category: SCALE_CATS[i], projects: [], ...mix[i % mix.length] }).replace(/'/g, "''");
    const title = name.replace(/'/g, "''");
    sql(`with n as (insert into content_items (type, slug, title, status, draft, sort_order, version, published_version, published_at) values ('technology', '${slug}', '${title}', 'published', '${data}'::jsonb, ${200 + i}, 1, 1, now()) returning id) insert into content_published (item_id, type, locale, slug, title, data, sort_order, version) select id, 'technology', 'en', '${slug}', '${title}', '${data}'::jsonb, ${200 + i}, 1 from n`);
  });
  return id;
}
module.exports = { seedVisualFixtures, seedCatalogueScale, sql, upload, merge };
