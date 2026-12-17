// Crawl audit of the locally served site (see seo-audit.sh). No browser and no dependency: fetch + small HTML readers.
// node seo-audit.cjs <closed|open> <out-dir> <public-origin>
const fs = require("fs");
const [mode, OUT, ORIGIN] = process.argv.slice(2);
const BASE = "http://localhost:3300";
let pass = 0, fail = 0; const failures = [], warnings = [];
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS " + name); } else { fail++; failures.push(name); console.log("  FAIL " + name + (extra ? "  -> " + String(extra).slice(0, 600) : "")); } };
const warn = (t) => { warnings.push(t); };
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`, "i")); return m ? decode(m[1]) : null; };
const metaOf = (html, key, val) => { for (const m of html.matchAll(/<meta\s[^>]*>/gi)) if (attr(m[0], key) === val) return attr(m[0], "content"); return null; };
const family = (p) => p === "/" ? "home" : /^\/(uae|saudi-arabia|europe)$/.test(p) ? "region" : /^\/work\/[^/]+$/.test(p) ? "case study" : /^\/technologies\/[^/]+$/.test(p) ? "technology" : /^\/insights\/[^/]+$/.test(p) ? "article" : /^\/careers\/[^/]+$/.test(p) ? "role"
  : /^\/(work|technologies|solutions|company|company\/team|insights|careers|contact)$/.test(p) ? "section: " + p : p === "/experience-finder" || p === "/inside-the-build" ? "feature: " + p : p === "/project-brief" ? "project brief (personal)" : p === "/privacy" ? "privacy" : p.startsWith("/admin") ? "admin" : p.startsWith("/api") ? "api" : "other";

async function get(path) {
  const res = await fetch(BASE + path, { redirect: "manual" });
  const type = res.headers.get("content-type") || "";
  const body = /html|text|xml|json/.test(type) ? await res.text() : "";
  return { status: res.status, type, body, xrobots: res.headers.get("x-robots-tag") || "", location: res.headers.get("location") };
}
function read(path, r) {
  const html = r.body, head = (html.match(/<head[\s\S]*?<\/head>/i) || [""])[0];
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ""])[1]).trim();
  const canonTag = (html.match(/<link\s[^>]*rel="canonical"[^>]*>/i) || [null])[0];
  const lds = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const ld = [], ldBad = [];
  for (const raw of lds) { try { ld.push(JSON.parse(raw)); } catch { ldBad.push(raw.slice(0, 80)); } if (/<\/script|<!--/i.test(raw)) ldBad.push("unsafe sequence"); }
  const links = new Set();
  for (const m of html.matchAll(/<a\s[^>]*href="([^"]+)"/gi)) { const h = decode(m[1]); if (h.startsWith("/") && !h.startsWith("//")) links.add(h.split("#")[0] || "/"); }
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>|<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<header[\s\S]*?<\/header>|<footer[\s\S]*?<\/footer>/gi, " ").replace(/<[^>]+>/g, " ");
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim());
  const metaRobots = metaOf(head, "name", "robots") || "";
  return { path, status: r.status, family: family(path.split("?")[0]), title, description: metaOf(head, "name", "description") || "", canonical: canonTag ? attr(canonTag, "href") : null,
    metaRobots, xrobots: r.xrobots, noindex: /noindex/i.test(metaRobots) || /noindex/i.test(r.xrobots), ogImage: metaOf(head, "property", "og:image"), ogUrl: metaOf(head, "property", "og:url"), ogTitle: metaOf(head, "property", "og:title"),
    h1: h1s, words: text.split(/\s+/).filter((w) => /[a-zA-Z]{2}/.test(w)).length, ld, ldBad, ldTypes: [...new Set(ld.flatMap((x) => [].concat(x["@type"] || [])))], links: [...links] };
}
// The media host is the storage service (the local stand-in here, the hosted storage in production): its addresses are not the site's own.
const MEDIA = /^http:\/\/127\.0\.0\.1:54321\/storage\//;
const strings = (o, out = []) => { if (typeof o === "string") out.push(o); else if (o && typeof o === "object") for (const v of Object.values(o)) strings(v, out); return out; };

(async () => {
  const robots = await get("/robots.txt"), sitemapRes = await get("/sitemap.xml"), llms = await get("/llms.txt");
  const sitemap = [...sitemapRes.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]));
  const lastmods = [...sitemapRes.body.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  // ---- crawl everything reachable from the navigation, plus the fixed list
  const start = ["/", "/work", "/technologies", "/solutions", "/company", "/company/team", "/uae", "/saudi-arabia", "/europe", "/insights", "/careers", "/contact", "/privacy", "/project-brief", "/experience-finder", "/inside-the-build"];
  const queue = [...start, ...(mode === "open" ? sitemap.map((u) => u.replace(ORIGIN, "") || "/") : [])], seen = new Map(), linkedFrom = new Map();
  while (queue.length && seen.size < 600) {
    const p = queue.shift(); if (seen.has(p)) continue;
    if (/^\/(admin|api|_next|setup-check)|\.(webp|jpg|png|svg|pdf|mp4|ico|txt|xml)$/i.test(p.split("?")[0])) continue;
    const r = await get(p); const page = /html/.test(r.type) ? read(p, r) : { path: p, status: r.status, family: family(p), links: [], ld: [], ldBad: [], ldTypes: [], h1: [], noindex: /noindex/.test(r.xrobots), xrobots: r.xrobots, location: r.location };
    seen.set(p, page);
    for (const l of page.links) { if (!linkedFrom.has(l)) linkedFrom.set(l, p); if (!seen.has(l)) queue.push(l); }
  }
  const pages = [...seen.values()], html200 = pages.filter((p) => p.status === 200 && p.title !== undefined), plain = html200.filter((p) => !p.path.includes("?"));
  console.log(`  (${pages.length} addresses fetched, ${plain.length} pages without a query string, sitemap ${sitemap.length})`);

  // ---- every mode
  const broken = pages.filter((p) => p.status >= 400 && !["/experience-finder", "/inside-the-build"].includes(p.path));
  ok("no internal link leads to a missing page or an error", broken.length === 0, broken.map((p) => `${p.path} (${p.status}) from ${linkedFrom.get(p.path)}`).join("; "));
  ok("every page has exactly one main heading with text", plain.every((p) => p.h1.length === 1 && p.h1[0].length > 2), plain.filter((p) => p.h1.length !== 1 || p.h1[0].length <= 2).map((p) => `${p.path}: ${p.h1.length}`).join("; "));
  ok("every page has a title and a description", plain.every((p) => p.title && p.description), plain.filter((p) => !p.title || !p.description).map((p) => p.path).join("; "));
  ok("meaningful text is in the initial HTML of every page (no page depends on scripts, canvas or video for its words)", plain.every((p) => p.noindex && mode === "open" || p.path === "/project-brief" || p.words >= 40), plain.filter((p) => p.path !== "/project-brief" && p.words < 40).map((p) => `${p.path}: ${p.words}`).join("; "));
  ok("structured data is valid JSON with no unsafe sequence, on every page", html200.every((p) => p.ldBad.length === 0), html200.filter((p) => p.ldBad.length).map((p) => p.path).join("; "));
  const leaked = html200.filter((p) => strings(p.ld).some((s) => !MEDIA.test(s) && /localhost|127\.0\.0\.1|vercel\.app/i.test(s)) || /localhost|vercel\.app/i.test(p.canonical || "") || /vercel\.app/i.test(p.ogUrl || ""));
  ok("no local or Vercel hostname appears in a canonical address, a sharing address or structured data", leaked.length === 0, leaked.map((p) => p.path).join("; "));
  ok("structured data carries no ratings, reviews, prices or offers", !html200.some((p) => strings(p.ld.map((x) => Object.keys(x))).length < 0) && !html200.some((p) => /aggregateRating|"Review"|"Offer"|priceRange|"price"/.test(JSON.stringify(p.ld))));
  const nf = await get("/this-page-does-not-exist"); ok("an unknown address answers 404 and is not indexable", nf.status === 404 && (/noindex/i.test(nf.body) || /noindex/i.test(nf.xrobots)));
  const priv = { "/admin/login": await get("/admin/login"), "/api/enquiries": await get("/api/enquiries"), "/setup-check": await get("/setup-check") };
  ok("admin, API and setup routes always send noindex", Object.values(priv).every((r) => /noindex/i.test(r.xrobots)), Object.entries(priv).map(([k, r]) => `${k}:${r.status}:${r.xrobots}`).join(" "));
  const brief = seen.get("/project-brief"); ok("the project brief (personal, transactional) is never indexable and states no canonical", !!brief && brief.noindex && !brief.canonical, brief && `${brief.metaRobots} ${brief.canonical}`);

  if (mode === "closed") {
    ok("CLOSED: every page sends the noindex header and the noindex tag", html200.every((p) => /noindex/i.test(p.xrobots) && /noindex/i.test(p.metaRobots)), html200.filter((p) => !(/noindex/i.test(p.xrobots) && /noindex/i.test(p.metaRobots))).map((p) => p.path).join("; "));
    ok("CLOSED: robots.txt is exactly 'User-Agent: * / Disallow: /'", robots.body.replace(/\r/g, "").split("\n").filter(Boolean).join("|") === "User-Agent: *|Disallow: /", robots.body);
    ok("CLOSED: the sitemap lists nothing and /llms.txt does not exist", sitemap.length === 0 && llms.status === 404);
    ok("CLOSED: with no approved public origin configured, no page states a canonical address", html200.every((p) => !p.canonical && !p.ogUrl), html200.filter((p) => p.canonical || p.ogUrl).slice(0, 5).map((p) => `${p.path}: ${p.canonical}`).join("; "));
  } else {
    const indexable = plain.filter((p) => !p.noindex), set = new Set(sitemap), url = (p) => ORIGIN + (p === "/" ? "" : p);
    ok("OPEN: robots.txt allows crawling, keeps /admin, /api, /setup-check and /privacy closed, and names the sitemap on the public origin", /Allow: \//.test(robots.body) && ["/admin", "/api", "/setup-check", "/privacy"].every((d) => robots.body.includes("Disallow: " + d)) && robots.body.includes(`Sitemap: ${ORIGIN}/sitemap.xml`));
    ok("OPEN: every sitemap address is on the public origin, answers 200, is indexable and names itself as canonical", sitemap.length > 10 && sitemap.every((u) => { const p = seen.get(u.replace(ORIGIN, "") || "/"); return u.startsWith(ORIGIN) && p && p.status === 200 && !p.noindex && p.canonical === u; }), sitemap.filter((u) => { const p = seen.get(u.replace(ORIGIN, "") || "/"); return !(p && p.status === 200 && !p.noindex && p.canonical === u); }).join("; "));
    ok("OPEN: the sitemap has no duplicate address and no address with a query string or fragment", new Set(sitemap).size === sitemap.length && sitemap.every((u) => !/[?#]/.test(u)));
    const now = Date.now(); ok("OPEN: sitemap dates, where present, are real record dates (not the time of the request)", lastmods.every((d) => now - Date.parse(d) > 60_000), lastmods.slice(0, 3).join(" "));
    const extra = indexable.filter((p) => !set.has(url(p.path)));
    ok("OPEN: every indexable page reachable from the navigation is in the sitemap (nothing indexable is forgotten)", extra.length === 0, extra.map((p) => p.path).join("; "));
    ok("OPEN: every indexable page states its own public address as canonical, with no query string", indexable.every((p) => p.canonical === url(p.path)), indexable.filter((p) => p.canonical !== url(p.path)).map((p) => `${p.path} -> ${p.canonical}`).join("; "));
    const dup = (key) => { const m = new Map(); for (const p of indexable) m.set(p[key], [...(m.get(p[key]) || []), p.path]); return [...m.entries()].filter(([, v]) => v.length > 1); };
    ok("OPEN: titles are unique across indexable pages", dup("title").length === 0, dup("title").map(([t, v]) => `"${t}": ${v.join(", ")}`).join("; "));
    const dd = dup("description"); if (dd.length) warn(`Repeated descriptions (fixture content; Content health reports the same on real content): ${dd.map(([, v]) => v.join(" = ")).join("; ").slice(0, 500)}`);
    ok("OPEN: every indexable page has a sharing title and a sharing address on the public origin", indexable.every((p) => p.ogTitle && p.ogUrl === url(p.path)), indexable.filter((p) => !(p.ogTitle && p.ogUrl === url(p.path))).map((p) => p.path).join("; "));
    const brandImg = indexable.filter((p) => /enginious-share\.png/.test(p.ogImage || "")); if (brandImg.length) warn(`Sharing image is the built-in brand panel (no picture chosen in the CMS and no default in Site settings): ${brandImg.length} of ${indexable.length} pages`);
    const shareRes = await fetch(BASE + "/brand/enginious-share.png"); ok("OPEN: the built-in sharing image is served as a public PNG", shareRes.status === 200 && /image\/png/.test(shareRes.headers.get("content-type") || ""));
    ok("OPEN: every indexable page has a sharing image at an absolute https address (the brand panel when the CMS provides none)", indexable.every((p) => p.ogImage && (/^https:\/\//.test(p.ogImage) || MEDIA.test(p.ogImage))), indexable.filter((p) => !p.ogImage || !(/^https:\/\//.test(p.ogImage) || MEDIA.test(p.ogImage))).slice(0, 3).map((p) => `${p.path}: ${p.ogImage}`).join("; "));
    ok("OPEN: every entity id in structured data is on the public origin", html200.every((p) => strings(p.ld.map((x) => JSON.stringify(x).match(/"@id":"[^"]+"/g) || [])).every((s) => s.includes(ORIGIN))));
    const types = (f) => [...new Set(indexable.filter((p) => p.family === f).flatMap((p) => p.ldTypes))];
    ok("OPEN: structured data by page type: Organization and WebSite on the home page, breadcrumbs on inner pages, CreativeWork on case studies", types("home").includes("Organization") && types("home").includes("WebSite") && types("case study").includes("CreativeWork") && indexable.filter((p) => p.family !== "home").every((p) => p.ldTypes.includes("BreadcrumbList")), indexable.filter((p) => p.family !== "home" && !p.ldTypes.includes("BreadcrumbList")).map((p) => p.path).join("; "));
    // visible copy and machine-readable data agree: every FAQ question in structured data is on the page
    const faqPages = html200.filter((p) => p.ldTypes.includes("FAQPage")); let faqOk = true, faqDetail = "";
    for (const p of faqPages) { const body = decode((await get(p.path)).body.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " "); for (const q of p.ld.filter((x) => x["@type"] === "FAQPage").flatMap((x) => x.mainEntity.map((e) => e.name))) if (!body.includes(q.replace(/\s+/g, " "))) { faqOk = false; faqDetail = `${p.path}: ${q}`; } }
    ok(`OPEN: every question in FAQ structured data is visible on its page (${faqPages.length} pages)`, faqOk, faqDetail);
    // query variants: one page to a search engine, state kept for the visitor
    const proj = sitemap.find((u) => u.includes("/work/")), slug = proj ? proj.split("/work/")[1] : "x";
    const variants = ["/contact?region=ksa&utm_source=test&utm_campaign=x", `/contact?project=${slug}`, "/work?utm_medium=email&gclid=abc", "/technologies?fbclid=1", "/uae?utm_source=newsletter", `/work/${slug}?ref=share`, "/solutions?x=1"];
    const vr = []; for (const v of variants) { const r = await get(v); vr.push({ v, ...read(v, r) }); }
    ok("OPEN: addresses with tracking parameters, an office, a reference project or filters answer 200 and name the plain page as canonical", vr.every((p) => p.status === 200 && p.canonical === url(p.v.split("?")[0])), vr.filter((p) => !(p.status === 200 && p.canonical === url(p.v.split("?")[0]))).map((p) => `${p.v}: ${p.status} ${p.canonical}`).join("; "));
    const privacy = seen.get("/privacy"); ok("OPEN: the privacy notice stays out of search and out of the sitemap", privacy && privacy.noindex && !set.has(ORIGIN + "/privacy"));
    ok("OPEN: admin, API and the project brief are not in the sitemap", !sitemap.some((u) => /\/admin|\/api|project-brief|setup-check/.test(u)));
    const llmsLinks = [...llms.body.matchAll(/\]\((https?:[^)\s]+)\)/g)].map((m) => m[1].split("#")[0]);
    ok("OPEN: /llms.txt lists only addresses that are in the sitemap", llms.status === 200 && llmsLinks.length > 5 && llmsLinks.every((u) => set.has(u)), llmsLinks.filter((u) => !set.has(u)).join("; "));
    // crawlable links between the four kinds of page
    const to = (p, re) => p.links.filter((l) => re.test(l)).length;
    const cs = indexable.filter((p) => p.family === "case study"), tc = indexable.filter((p) => p.family === "technology"), rg = indexable.filter((p) => p.family === "region");
    for (const p of rg) if (to(p, /^\/work\/[^/?]+$/) === 0) warn(`${p.path} links to no project: no published project is recorded for that region in the fixtures (the block is hidden, not left empty)`);
    ok("OPEN: every regional page links to services and to its own enquiry route, and to projects where the region has published projects", rg.length === 3 && rg.every((p) => to(p, /^\/solutions/) > 0 && to(p, /^\/contact\?region=/) > 0) && rg.filter((p) => to(p, /^\/work\/[^/?]+$/) > 0).length >= 2, rg.map((p) => `${p.path}: work ${to(p, /^\/work\/[^/?]+$/)} solutions ${to(p, /^\/solutions/)} contact ${to(p, /^\/contact\?region=/)}`).join("; "));
    const csNoTech = cs.filter((p) => to(p, /^\/technologies\/[^/?]+$/) === 0), tcNoWork = tc.filter((p) => to(p, /^\/work\/[^/?]+$/) === 0);
    if (csNoTech.length) warn(`Case studies with no link to a technology page (no technology recorded, or it has no page): ${csNoTech.length} of ${cs.length}`);
    if (tcNoWork.length) warn(`Technology pages with no link to a case study (none recorded): ${tcNoWork.length} of ${tc.length}`);
    ok("OPEN: case studies and technology pages link to each other where the records are connected", cs.length > 0 && tc.length > 0 && csNoTech.length < cs.length && tcNoWork.length < tc.length);
  }

  // ---- evidence: the matrix and a few sanitized heads (fixture content only)
  const fam = new Map(); for (const p of plain) if (!fam.has(p.family)) fam.set(p.family, p);
  const row = (p) => `| ${p.family} | \`${p.path}\` | ${p.status} | ${p.noindex ? "noindex" : "index"} | ${p.canonical ? "`" + p.canonical.replace(ORIGIN, "") + "` on the public origin" : "none"} | ${mode === "open" ? (sitemap.includes(ORIGIN + (p.path === "/" ? "" : p.path)) ? "yes" : "no") : "empty"} | ${p.ogImage ? "yes" : "no"} | ${p.ldTypes.join(", ") || "none"} |`;
  const md = [`# Route matrix observed locally: ${mode === "open" ? "SIMULATED LAUNCH" : "CLOSED"} (fixtures; ${new Date().toISOString().slice(0, 10)})`, "", `${pages.length} addresses fetched; ${plain.length} pages; sitemap ${sitemap.length}; robots.txt ${robots.body.split("\n").filter(Boolean).length} lines; /llms.txt ${llms.status}.`, "",
    "| Route family | Example | Status | Robots | Canonical | In sitemap | Sharing image | Structured data |", "|---|---|---|---|---|---|---|---|", ...[...fam.values()].map(row),
    ...["/experience-finder", "/inside-the-build"].filter((p) => seen.get(p) && seen.get(p).status === 404).map((p) => `| feature: ${p} | \`${p}\` | 404 | not served (feature off or not ready) | none | no | no | none |`),
    "", `## Checks: ${pass} passed, ${fail} failed`, ...failures.map((f) => `- FAILED: ${f}`), "", "## Notes", ...(warnings.length ? warnings.map((w) => `- ${w}`) : ["- none"]), ""].join("\n");
  fs.writeFileSync(`${OUT}/matrix-${mode}.md`, md);
  fs.writeFileSync(`${OUT}/robots-${mode}.txt`, robots.body); fs.writeFileSync(`${OUT}/sitemap-${mode}.xml`, sitemapRes.body); if (llms.status === 200) fs.writeFileSync(`${OUT}/llms-${mode}.txt`, llms.body);
  for (const p of ["/", "/uae", proj0(sitemap)].filter(Boolean)) { const r = await get(p); const head = (r.body.match(/<head[\s\S]*?<\/head>/i) || [""])[0].replace(/<script(?![^>]*ld\+json)[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<link\s[^>]*rel="(preload|stylesheet|modulepreload)"[^>]*>/gi, "").replace(/></g, ">\n<"); const lds = [...r.body.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi)].map((m) => m[0]).join("\n"); fs.writeFileSync(`${OUT}/head-${mode}${p === "/" ? "-home" : p.replace(/\//g, "-")}.html`, `<!-- ${p}: response header X-Robots-Tag: ${r.xrobots || "(none)"} -->\n${head}\n<!-- structured data found in the page -->\n${lds}\n`); }
  fs.writeFileSync(`${OUT}/pages-${mode}.json`, JSON.stringify(plain.map(({ ld, links, ...p }) => ({ ...p, links: links.length })), null, 1));
  for (const w of warnings) console.log("  NOTE " + w);
  console.log(`\nseo-audit ${mode}: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
  function proj0(sm) { const u = sm.find((x) => x.includes("/work/")); return u ? u.replace(ORIGIN, "") : (plain.find((p) => p.family === "case study") || {}).path; }
})().catch((e) => { console.error(e); process.exit(1); });
