// Generates the world basemap (public/art/map-land.svg) and projected marker positions (src/content/map.ts)
// from real geographic data (Natural Earth via `world-atlas`). Run: node scripts/build-map.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoMercator, geoPath, geoGraticule } from "d3-geo";
import { feature, mesh } from "topojson-client";

const require = createRequire(import.meta.url);
const read = (n) => JSON.parse(readFileSync(require.resolve(`world-atlas/${n}`), "utf8"));
const land = read("land-110m.json");
const countries = read("countries-110m.json");

const W = 1200, H = 620;
const extent = { type: "MultiPoint", coordinates: [[-128, -36], [128, -36], [128, 62], [-128, 62]] };
const projection = geoMercator().fitExtent([[0, 0], [W, H]], extent);
const path = geoPath(projection).digits(1);
const pct = ([lon, lat]) => { const [x, y] = projection([lon, lat]); return [+((x / W) * 100).toFixed(3), +((y / H) * 100).toFixed(3)]; };

// Real coordinates [lon, lat]. precision: "city" | "country" (country = a representative point; NOT a city).
export const PLACES = [
  { id: "dubai", name: "Dubai", country: "UAE", ll: [55.27, 25.2], precision: "city" },
  { id: "abu-dhabi", name: "Abu Dhabi", country: "UAE", ll: [54.37, 24.47], precision: "city" },
  { id: "muscat", name: "Muscat", country: "Oman", ll: [58.41, 23.59], precision: "city" },
  { id: "doha", name: "Doha", country: "Qatar", ll: [51.53, 25.29], precision: "city" },
  { id: "bahrain", name: "Bahrain", country: "Bahrain", ll: [50.55, 26.07], precision: "country" },
  { id: "kuwait", name: "Kuwait", country: "Kuwait", ll: [47.6, 29.3], precision: "country" },
  { id: "riyadh", name: "Riyadh", country: "Saudi Arabia", ll: [46.68, 24.71], precision: "city" },
  { id: "jeddah", name: "Jeddah", country: "Saudi Arabia", ll: [39.17, 21.54], precision: "city" },
  { id: "madinah", name: "Madinah", country: "Saudi Arabia", ll: [39.61, 24.47], precision: "city" },
  { id: "baku", name: "Baku", country: "Azerbaijan", ll: [49.87, 40.41], precision: "city" },
  { id: "hannover", name: "Hannover", country: "Germany", ll: [9.73, 52.37], precision: "city" },
  { id: "vienna", name: "Vienna", country: "Austria", ll: [16.37, 48.21], precision: "city" },
  { id: "amsterdam", name: "Amsterdam", country: "Netherlands", ll: [4.9, 52.37], precision: "city" },
  { id: "barcelona", name: "Barcelona", country: "Spain", ll: [2.17, 41.39], precision: "city" },
  { id: "paris", name: "Paris", country: "France", ll: [2.35, 48.86], precision: "city" },
  { id: "london", name: "London", country: "United Kingdom", ll: [-0.13, 51.51], precision: "city" },
  { id: "miami", name: "Miami", country: "United States", ll: [-80.19, 25.76], precision: "city" },
  { id: "las-vegas", name: "Las Vegas", country: "United States", ll: [-115.14, 36.17], precision: "city" },
  { id: "brazil", name: "Brazil", country: "Brazil", ll: [-52, -12], precision: "country" },
  { id: "shanghai", name: "Shanghai", country: "China", ll: [121.47, 31.23], precision: "city" },
  // European branch office: Poznań (city confirmed by the owner). The id stays "poland" (views, route and aliases refer to it).
  { id: "poland", name: "Poznań", country: "Poland", ll: [16.9252, 52.4064], precision: "city" },
];
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const x0 = pct([0, 0]), x1 = pct([10, 0]), y1 = pct([0, 40]);
const proj = { ax: +((x1[0] - x0[0]) / 10).toFixed(6), bx: +x0[0].toFixed(4), ay: +((x0[1] - y1[1]) / merc(40)).toFixed(6), by: +x0[1].toFixed(4) };
const points = Object.fromEntries(PLACES.map((p) => [p.id, pct(p.ll)]));

// Zoom views: [lonMin, latMin, lonMax, latMax] -> projected percent box
const VIEWS = { world: null, gulf: [34, 17, 64, 34], uae: [51.8, 22.6, 59.2, 26.8], europe: [-10, 36, 30, 58] };
const views = {};
for (const [k, b] of Object.entries(VIEWS)) {
  if (!b) { views[k] = { x: 0, y: 0, w: 100, h: 100 }; continue; }
  const [x0, y1] = pct([b[0], b[3]]); const [x1, y0] = pct([b[2], b[1]]);
  views[k] = { x: +x0.toFixed(2), y: +y1.toFixed(2), w: +(x1 - x0).toFixed(2), h: +(y0 - y1).toFixed(2) };
}

const landPath = path(feature(land, land.objects.land));
const borders = path(mesh(countries, countries.objects.countries, (a, b) => a !== b));
const grat = path(geoGraticule().step([15, 15])());
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><path d="${grat}" fill="none" stroke="#27cdd8" stroke-opacity=".07" stroke-width=".6"/><path d="${landPath}" fill="#27cdd8" fill-opacity=".17" stroke="#46e9f3" stroke-opacity=".4" stroke-width=".7" stroke-linejoin="round"/><path d="${borders}" fill="none" stroke="#27cdd8" stroke-opacity=".16" stroke-width=".4"/></svg>`;
writeFileSync(new URL("../public/art/map-land.svg", import.meta.url), svg);

// Regional detail layers (Phase 4 correction pass). The world basemap is drawn from 1:110m data, which is too coarse once the map zooms
// to the Gulf, the UAE or Europe. Each detail file redraws ONE region from 1:50m data in the same projection, clipped to the region plus
// a margin, with the region's box as its viewBox, so the page can lay it exactly over the basemap. Loaded only when a visitor zooms.
const land50 = read("land-50m.json"), countries50 = read("countries-50m.json");
const DETAIL = { gulf: { view: "gulf", margin: 0.45, stroke: 0.13 }, europe: { view: "europe", margin: 0.3, stroke: 0.16 } };
const detail = {};
for (const [name, d] of Object.entries(DETAIL)) {
  const v = views[d.view];
  const box = { x: +(v.x - v.w * d.margin).toFixed(2), y: +(v.y - v.h * d.margin).toFixed(2), w: +(v.w * (1 + 2 * d.margin)).toFixed(2), h: +(v.h * (1 + 2 * d.margin)).toFixed(2) };
  const px = { x0: (box.x / 100) * W, y0: (box.y / 100) * H, x1: ((box.x + box.w) / 100) * W, y1: ((box.y + box.h) / 100) * H };
  const clipped = geoMercator().fitExtent([[0, 0], [W, H]], extent).clipExtent([[px.x0, px.y0], [px.x1, px.y1]]);
  const dp = geoPath(clipped).digits(name === "gulf" ? 2 : 1);
  const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${px.x0.toFixed(2)} ${px.y0.toFixed(2)} ${(px.x1 - px.x0).toFixed(2)} ${(px.y1 - px.y0).toFixed(2)}" preserveAspectRatio="none"><rect x="${px.x0.toFixed(2)}" y="${px.y0.toFixed(2)}" width="${(px.x1 - px.x0).toFixed(2)}" height="${(px.y1 - px.y0).toFixed(2)}" fill="#03131d"/><path d="${dp(geoGraticule().step([5, 5])())}" fill="none" stroke="#27cdd8" stroke-opacity=".09" stroke-width="${d.stroke * 0.7}"/><path d="${dp(feature(land50, land50.objects.land))}" fill="#27cdd8" fill-opacity=".16" stroke="#46e9f3" stroke-opacity=".55" stroke-width="${d.stroke}" stroke-linejoin="round"/><path d="${dp(mesh(countries50, countries50.objects.countries, (a, b) => a !== b))}" fill="none" stroke="#27cdd8" stroke-opacity=".3" stroke-width="${d.stroke * 0.7}" stroke-dasharray="${d.stroke * 5} ${d.stroke * 4}"/></svg>`;
  writeFileSync(new URL(`../public/art/map-${name}.svg`, import.meta.url), out);
  detail[name] = box;
  console.log(`map-${name}.svg`, out.length, "bytes", JSON.stringify(box));
}
const ts = `// GENERATED by scripts/build-map.mjs from Natural Earth (world-atlas). Do not edit by hand.\nexport const MAP = ${JSON.stringify({ width: W, height: H, aspect: +(W / H).toFixed(4), proj, points, views, detail })} as const;\n`;
writeFileSync(new URL("../src/content/map.ts", import.meta.url), ts);
console.log("map-land.svg", svg.length, "bytes | views", JSON.stringify(views));
