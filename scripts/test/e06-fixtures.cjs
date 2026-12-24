// LOCAL FIXTURES for Enhancement 06 (galleries). Every picture and film is generated here, says FIXTURE on its face and carries a visible
// mark at EVERY edge (red TOP bar, green BOTTOM bar, blue LEFT bar, yellow RIGHT bar, plus corner ticks), so any crop, stretch or letterbox
// can be seen. Nothing is real Enginious content and nothing leaves the local test database. Films are tiny generated stand-ins served by
// Playwright routes (routeFixtureMedia), never fetched from a real provider.
//
//   node scripts/test/e06-fixtures.cjs [BASE]        uploads the pictures as the local admin and assigns the scenarios below
//
// Scenarios (project slug -> what it holds). The same data is written for the main build and the feature build, so before/after is like for like.
const sharp = require("sharp");
const fs = require("fs");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");
const { upload, merge, sql } = require("./lib-fixtures.cjs");
const { adoptAll } = require("./lib-adopt.cjs");
const { publishInEditor } = require("./lib-phase5.cjs");

const OUT = process.env.E06_MEDIA_DIR || "/var/tmp/e06-media";
fs.mkdirSync(OUT, { recursive: true });

/** One labelled picture. rotate: store sideways with EXIF orientation 6, as a phone does (it must display portrait). */
function marked(label, w, h, hue, { rotate = false } = {}) {
  const [sw, sh] = rotate ? [h, w] : [w, h]; // stored size
  const t = Math.round(Math.min(w, h) * 0.035), f = Math.round(Math.min(w, h) * 0.06);
  // draw in DISPLAY space, then (if rotating) rotate the pixels back so the EXIF flag restores the display view
  const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,14%)"/><stop offset="1" stop-color="hsl(${hue},60%,30%)"/></linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>
  <rect x="0" y="0" width="${w}" height="${t}" fill="#ff2d2d"/><rect x="0" y="${h - t}" width="${w}" height="${t}" fill="#22cc55"/>
  <rect x="0" y="0" width="${t}" height="${h}" fill="#2d6bff"/><rect x="${w - t}" y="0" width="${t}" height="${h}" fill="#ffd500"/>
  <g fill="#fff" font-family="sans-serif" font-weight="700" text-anchor="middle">
    <text x="${w / 2}" y="${t + f * 1.2}" font-size="${f}">TOP</text><text x="${w / 2}" y="${h - t - f * 0.5}" font-size="${f}">BOTTOM</text>
    <text x="${t + f * 0.4}" y="${h / 2}" font-size="${f}" transform="rotate(-90 ${t + f * 0.4} ${h / 2})">LEFT</text>
    <text x="${w - t - f * 0.4}" y="${h / 2}" font-size="${f}" transform="rotate(90 ${w - t - f * 0.4} ${h / 2})">RIGHT</text>
    <text x="${w / 2}" y="${h / 2 - f * 0.4}" font-size="${f * 1.4}">FIXTURE</text><text x="${w / 2}" y="${h / 2 + f * 1.1}" font-size="${f}">${label} ${w}x${h}</text></g>
  <path d="M${t} ${t * 4} V${t} H${t * 4} M${w - t} ${t * 4} V${t} H${w - t * 4} M${t} ${h - t * 4} V${h - t} H${t * 4} M${w - t} ${h - t * 4} V${h - t} H${w - t * 4}" stroke="#fff" stroke-width="${t * 0.6}" fill="none"/>
  <circle cx="${w * 0.5}" cy="${h * 0.5}" r="${Math.min(w, h) * 0.3}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="${t * 0.4}"/></svg>`;
  let s = sharp(Buffer.from(svg));
  if (rotate) s = s.rotate(-90).withMetadata({ orientation: 6 }); // pixels turned back; the flag turns them forward again
  return s.jpeg({ quality: 84 }).toBuffer().then((b) => ({ b, sw, sh }));
}

const SHAPES = {
  land: [1920, 1080], port: [1080, 1920], p45: [1080, 1350], sq: [1200, 1200], ultra: [2520, 1080], l32: [1800, 1200], l43: [1600, 1200], p34: [1200, 1600],
};


/** High-contrast subjects at KNOWN off-centre places, for framing proofs: magenta at (x1,y1) and cyan at (x2,y2) as fractions, plus the four edge bars. */
function subject(label, w, h, a, b) {
  const t = Math.round(Math.min(w, h) * 0.03), r = Math.min(w, h) * 0.07;
  const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="#101418"/>
  <rect x="0" y="0" width="${w}" height="${t}" fill="#ff2d2d"/><rect x="0" y="${h - t}" width="${w}" height="${t}" fill="#22cc55"/><rect x="0" y="0" width="${t}" height="${h}" fill="#2d6bff"/><rect x="${w - t}" y="0" width="${t}" height="${h}" fill="#ffd500"/>
  <circle cx="${w * a[0]}" cy="${h * a[1]}" r="${r}" fill="#ff00ff"/><circle cx="${w * b[0]}" cy="${h * b[1]}" r="${r}" fill="#00ffff"/>
  <text x="${w / 2}" y="${h / 2}" fill="#888" font-size="${r * 0.8}" font-family="sans-serif" text-anchor="middle">FIXTURE ${label} ${w}x${h}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}
const PHOTO_SRC = ["pexels-abul-lais-2161703794-39470846.jpg", "pexels-atulm0han-17914746.jpg", "poznan_at_night.jpeg"].map((f) => require("path").join(__dirname, "../../assets/originals/regions", f));
/** A genuine photograph (the three licensed region photographs already in the repository) cropped to a shape around (fx, fy). Evidence only: uploaded to the local test database. */
async function photoCrop(src, w, h, fx, fy) {
  const im = sharp(src).rotate(); const m = await im.metadata(); const W = m.width, H = m.height;
  const rr = w / h; let cw = W, ch = Math.round(W / rr); if (ch > H) { ch = H; cw = Math.round(H * rr); }
  const left = Math.max(0, Math.min(W - cw, Math.round(fx * W - cw / 2))), top = Math.max(0, Math.min(H - ch, Math.round(fy * H - ch / 2)));
  return sharp(src).rotate().extract({ left, top, width: cw, height: ch }).resize(w, h, { fit: "fill" }).jpeg({ quality: 86 }).toBuffer();
}
// [source index, shape, centre x, centre y]: 14 distinct crops of 3 real photographs
const PHOTOS = [[0, "land", .5, .5], [1, "land", .5, .5], [2, "land", .5, .5], [0, "port", .3, .5], [1, "port", .5, .4], [2, "port", .45, .5], [0, "p45", .7, .5], [1, "p45", .4, .6], [2, "l32", .6, .5], [0, "l32", .25, .5], [1, "sq", .5, .5], [2, "port", .75, .5], [2, "ultra", .5, .5], [0, "p34", .5, .5]];

/** Films: tiny generated stand-ins with the same edge marks (drawbox needs no font). */
function film(name, w, h) {
  const file = `${OUT}/${name}.mp4`;
  if (fs.existsSync(file)) return file;
  const t = Math.round(Math.min(w, h) * 0.035);
  const vf = `drawbox=x=0:y=0:w=${w}:h=${t}:color=red:t=fill,drawbox=x=0:y=${h - t}:w=${w}:h=${t}:color=green:t=fill,drawbox=x=0:y=0:w=${t}:h=${h}:color=blue:t=fill,drawbox=x=${w - t}:y=0:w=${t}:h=${h}:color=yellow:t=fill`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=24`, "-f", "lavfi", "-i", "sine=frequency=330:sample_rate=44100", "-t", "6", "-vf", vf, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-shortest", "-movflags", "+faststart", file]);
  return file;
}
const FILMS = { land: [640, 360], port: [360, 640], sq: [480, 480], p45: [432, 540], ultra: [840, 360] };
const FILM_HOST = "https://fixture-media.test";
const filmUrl = (k) => `${FILM_HOST}/${k}.mp4`;
const YT = { short: "https://www.youtube.com/shorts/AbCdEfGh123", std: "https://youtu.be/dQw4w9WgXcQ", drive: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view" };

/** Serve the stand-ins: films, provider thumbnails and provider embed frames. Call on every Playwright context that opens a public page. */
async function routeFixtureMedia(ctx) {
  for (const k of Object.keys(FILMS)) film(k, ...FILMS[k]);
  await ctx.route(`${FILM_HOST}/**`, async (r) => {
    const k = new URL(r.request().url()).pathname.replace(/^\/|\.mp4$/g, "");
    const f = `${OUT}/${k}.mp4`; if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
    const buf = fs.readFileSync(f); const range = r.request().headers().range;
    if (range) { const m = /bytes=(\d+)-(\d*)/.exec(range); const s = +m[1], e = m[2] ? +m[2] : buf.length - 1; return r.fulfill({ status: 206, headers: { "content-type": "video/mp4", "accept-ranges": "bytes", "content-range": `bytes ${s}-${e}/${buf.length}` }, body: buf.subarray(s, e + 1) }); }
    r.fulfill({ status: 200, headers: { "content-type": "video/mp4", "accept-ranges": "bytes" }, body: buf });
  });
  const thumb = async (r, shape) => { const [w, h] = SHAPES[shape]; r.fulfill({ status: 200, contentType: "image/jpeg", body: (await marked("provider thumb", w / 3 | 0, h / 3 | 0, 200)).b }); };
  await ctx.route("https://i.ytimg.com/**", (r) => thumb(r, "land"));
  await ctx.route("https://drive.google.com/thumbnail**", (r) => thumb(r, "land"));
  await ctx.route(/https:\/\/www\.youtube-nocookie\.com\/embed\/.*/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<html><body style="margin:0;background:#123;color:#fff;font:700 20px sans-serif;display:grid;place-items:center;height:100vh">FIXTURE provider player (stand-in)</body></html>` }));
  await ctx.route(/https:\/\/drive\.google\.com\/file\/d\/.*\/preview/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<html><body style="margin:0;background:#321;color:#fff;font:700 20px sans-serif;display:grid;place-items:center;height:100vh">FIXTURE Drive player (stand-in)</body></html>` }));
}

/** Uploads the pictures and assigns the scenarios. Returns { ids, scenarios }. Local test database only. */
async function seedGalleryFixtures(p, BASE) {
  const ids = {};
  const up = async (key, label, shape, hue, opt) => {
    const [w, h] = SHAPES[shape]; const { b } = await marked(label, w, h, hue, opt);
    ids[key] = await upload(p, BASE, `e06-${key}.jpg`, "image/jpeg", b, `Fixture ${label} ${w}x${h}`);
  };
  const plan = [["l1", "land 1", "land", 190], ["l2", "land 2", "land", 160], ["l3", "land 3", "land", 210], ["l4", "land 4", "land", 140], ["l5", "land 5", "l32", 180], ["l6", "land 6", "l43", 230],
    ["p1", "port 1", "port", 20], ["p2", "port 2", "port", 300], ["p3", "port 3", "p45", 340], ["p4", "port 4", "p34", 60], ["p5", "port 5", "port", 100], ["p6", "port 6", "p45", 270],
    ["s1", "square", "sq", 120], ["u1", "ultra", "ultra", 200], ["u2", "ultra 2", "ultra", 170], ["w1", "wide cover", "land", 175]];
  for (const [k, l, s, h] of plan) await up(k, l, s, h);
  await up("rot", "phone rotated", "port", 80, { rotate: true });
  sql("update media_assets set published = true, visibility = 'public'");
  const g = (...ks) => ks.map((k) => ({ image: ids[k], caption: `Caption ${k}` }));
  let vn = 0; const v = (k, title, extra = {}) => ({ uid: "fx" + String(++vn).padStart(3, "0"), title, video_url: typeof k === "string" && k.startsWith("http") ? k : filmUrl(k), ...extra });
  const S = {}; // scenario name -> { type, slug, data }
  // A direct file cannot be measured without loading it, so the editor chooses the shape: stand-in films named port / sq get that format (as a person would in the CMS).
  const FMT = (url) => (/\/port\.mp4$/.test(url) ? "portrait" : /\/sq\.mp4$/.test(url) ? "square" : undefined);
  const add = (name, type, slug, data) => {
    const fr = [...(data.gallery_framing ?? [])];
    if (data.video_url && FMT(data.video_url)) fr.push({ ref: "film:main", format: FMT(data.video_url) });
    for (const f of data.videos ?? []) if (f.uid && FMT(f.video_url)) fr.push({ ref: "film:" + f.uid, format: FMT(f.video_url) });
    if (fr.length) data = { ...data, gallery_framing: fr };
    S[name] = { type, slug, data }; merge(type, slug, data);
  };
  // ---- Work
  add("w-six-mixed", "project", "whx", { video_url: filmUrl("land"), video_poster: ids.w1, gallery: g("l1", "p1", "l2", "l3", "p2"), media: [] });
  add("w-none", "project", "ifat", { media: [], gallery: [], videos: [] });
  add("w-one-photo", "project", "world-defense-show", { media: [], gallery: g("l1") });
  add("w-one-portrait-film", "project", "cop30", { media: [], gallery: [], video_url: filmUrl("port"), video_poster: ids.p1 });
  add("w-two", "project", "gitex", { media: [], gallery: g("l1", "p1") });
  add("w-three", "project", "cityscape", { media: [], gallery: g("l1", "l2", "p1") });
  add("w-five-with-film", "project", "dubai-air-show", { media: [], video_poster: ids.l1, gallery: g("l1", "l2", "p1", "l3"), videos: [v("port", "Portrait film", { video_poster: ids.p2 })] });
  add("w-seven", "project", "idex", { media: [], gallery: g("l1", "l2", "p1", "l3", "p2", "l4", "s1") });
  add("w-twelve-plus", "project", "leap", { media: [], video_url: YT.std, video_poster: ids.w1, gallery: g("l1", "p1", "l2", "s1", "p2", "l3", "u1", "p3", "l4", "p4", "l5", "l6", "p5"), videos: [v("port", "Interleaved portrait"), v(YT.short, "Short"), v("land", "Landscape extra")] });
  add("w-all-portrait", "project", "arab-health", { media: [], gallery: g("p1", "p2", "p3", "p4", "p5", "p6") });
  add("w-all-wide", "project", "iktva", { media: [], gallery: g("u1", "u2", "l1", "l2", "l3", "l5") });
  add("w-photos-only-long-caption", "project", "money-20-20", { media: [], gallery: [{ image: ids.l1, caption: "A deliberately long caption that runs to several lines so the tile, the filmstrip and the theatre caption can be checked for wrapping and truncation. ".repeat(3) }, ...g("p1", "l2", "s1")] });
  add("w-films-only", "project", "atm", { media: [], gallery: [], videos: [v(YT.short, "Shorts film"), v(YT.std, "Standard YouTube"), v(YT.drive, "Drive film"), v("sq", "Square file"), v("ultra", "Ultrawide file")] });
  add("w-legacy-media-only", "project", "fifa-arab-cup", { gallery: [], media: [ids.l1, ids.p1, ids.l2], videos: [] });
  add("w-cover-also-gallery", "project", "f1-etihad", { media: [], video_poster: ids.l1, gallery: g("l1", "l2", "p1"), video_url: filmUrl("land") });
  add("w-rotated-phone", "project", "restatex", { media: [], gallery: g("rot", "l1", "p1") });
  // ---- Technology
  add("t-five-with-film", "technology", "arc-shift", { video_url: filmUrl("land"), video_poster: ids.l1, media: [ids.l1, ids.l2, ids.p1, ids.l3] });
  add("t-legacy-media-only", "technology", "tri-helix", { media: [ids.l1, ids.l2] });
  add("t-one-portrait", "technology", "holofan", { media: [ids.p1] });
  add("t-none", "technology", "sliding-screen", { media: [] });
  add("t-two", "technology", "kinetic-wall-ceiling", { media: [ids.l1, ids.l2] });
  add("t-cover-also-gallery", "technology", "immersive-room", { video_poster: ids.l1, media: [ids.l1, ids.l2, ids.l3] });
  add("t-twelve", "technology", "interactive-wall", { media: ["l1", "l2", "p1", "l3", "s1", "l4", "u1", "p2", "l5", "l6", "p3", "u2"].map((k) => ids[k]) });
  add("t-portrait-film-plus-extra", "technology", "holotube", { video_url: filmUrl("port"), video_poster: ids.p1, media: [ids.l1, ids.p2, ids.l2] });
  // ---- Enhancement 06 review pass: framing proofs and realistic photographs
  const sjL = await subject("subject wide", 1600, 900, [0.14, 0.5], [0.86, 0.5]), sjP = await subject("subject tall", 900, 1600, [0.5, 0.12], [0.5, 0.88]);
  ids.sjL = await upload(p, BASE, "e06-sjL.jpg", "image/jpeg", sjL, "Fixture subject wide 1600x900"); ids.sjP = await upload(p, BASE, "e06-sjP.jpg", "image/jpeg", sjP, "Fixture subject tall 900x1600");
  const ph = [];
  for (let i = 0; i < PHOTOS.length; i++) { const [si, shape, fx, fy] = PHOTOS[i]; const [w, h] = SHAPES[shape]; ids["ph" + (i + 1)] = await upload(p, BASE, `e06-ph${i + 1}.jpg`, "image/jpeg", await photoCrop(PHOTO_SRC[si], Math.round(w * 0.8), Math.round(h * 0.8), fx, fy), `Photograph ${i + 1} (${shape})`); ph.push(ids["ph" + (i + 1)]); }
  sql("update media_assets set published = true, visibility = 'public'");
  const P = (...ns) => ns.map((n) => ({ image: ids["ph" + n], caption: `Photograph ${n}` }));
  add("w-framing-wide", "project", "aldar-wilds", { media: [], video_url: "", video_poster: "", videos: [], gallery: [{ image: ids.l1 }, { image: ids.l2 }, { image: ids.sjL, caption: "Subject wide" }, { image: ids.sjP, caption: "Subject tall" }, { image: ids.l3 }] });
  add("w-framing-shared", "project", "chronicles-ahmed-al-maghribi", { media: [], videos: [], gallery: [{ image: ids.sjL }, { image: ids.sjP }, { image: ids.l1 }] });
  add("w-framing-other", "project", "f1-jeddah", { media: [], videos: [], gallery: [{ image: ids.sjL }, { image: ids.l1 }] });
  add("w-real-six", "project", "fahid-island", { media: [], gallery: P(1, 4, 2, 3, 7, 5), video_url: filmUrl("land"), video_poster: ids.ph1 });
  add("w-real-portrait", "project", "games-of-the-future", { media: [], gallery: P(4, 5, 6, 12, 8, 14) });
  add("w-real-wide", "project", "global-health-exhibition", { media: [], gallery: P(1, 2, 3, 13, 9, 10) });
  add("w-real-three", "project", "umrah-ziyarah-forum", { media: [], gallery: P(1, 4, 2) });
  add("w-real-two-portrait", "project", "hajj-umrah-exhibition", { media: [], gallery: P(4, 5) });
  add("w-real-seven", "project", "invest-qatar", { media: [], gallery: P(1, 4, 2, 5, 3, 6, 11) });
  add("w-real-twelve", "project", "world-future-energy-summit", { media: [], video_url: filmUrl("land"), video_poster: ids.ph2, gallery: P(1, 4, 2, 5, 3, 6, 7, 8, 9, 10, 11, 12), videos: [v("port", "Portrait demo", { video_poster: ids.ph4 })] });
  add("t-framing", "technology", "ai-assistant", { media: [ids.sjL, ids.sjP, ids.l1], video_url: "", video_poster: "", videos: [], gallery: [] });
  add("t-real-switch", "technology", "ar-vr", { media: [], gallery: P(1, 2), video_url: filmUrl("land"), video_poster: ids.ph1, videos: [v("port", "Portrait demo", { video_poster: ids.ph4 })] });
  add("t-real-portrait-first", "technology", "ai-photobooth", { media: [], gallery: P(4, 1, 5), video_url: filmUrl("port"), video_poster: ids.ph4 });
  return { ids, scenarios: S };
}

module.exports = { subject, photoCrop, PHOTOS, seedGalleryFixtures, routeFixtureMedia, marked, film, FILMS, FILM_HOST, filmUrl, YT, SHAPES, OUT };

if (require.main === module) (async () => {
  const BASE = process.argv[2] || "http://localhost:3300";
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await p.goto(BASE + "/admin/login", { waitUntil: "load" }); await p.fill("#email", "admin@test.local"); await p.fill("#password", "correct-horse-battery");
  await p.getByRole("button", { name: /sign in/i }).click(); await p.waitForURL(/\/admin\/?$/, { timeout: 20000 }).catch(() => {});
  const adopted = Number(require("./lib-fixtures.cjs").sql("select count(*) from content_published where type='project'")) > 0; // re-runs reuse the adopted content
  if (!adopted) await adoptAll(p, BASE, ["project", "technology", "setting", "client", "solution"]);
  const r = await seedGalleryFixtures(p, BASE);
  await publishInEditor(p, BASE, "project", "whx"); // refreshes the public cache so the pages show the new data
  fs.writeFileSync(`${OUT}/ids.json`, JSON.stringify(r, null, 1));
  console.log("seeded", Object.keys(r.scenarios).length, "scenarios,", Object.keys(r.ids).length, "pictures");
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
