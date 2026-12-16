import test from "node:test";
import assert from "node:assert/strict";
import { checkVideoSource, classifyVideoUrl, isBlockedHost, isPrivateAddress, videoCoverState, MEDIA_COMPATIBILITY, type VideoCheckDeps } from "./video-check.ts";

type Res = { status: number; headers?: Record<string, string>; body?: unknown };
const deps = (answers: Record<string, Res | Error>, lookup?: Record<string, string[]>): VideoCheckDeps & { calls: string[] } => {
  const calls: string[] = [];
  return { calls, lookup: lookup ? async (h) => lookup[h] ?? [] : undefined, fetch: async (url, init) => {
    calls.push(`${init.method} ${url}`);
    const a = answers[url] ?? answers["*"]; if (!a) throw new Error("unreachable"); if (a instanceof Error) throw a;
    return { status: a.status, headers: { get: (n: string) => a.headers?.[n.toLowerCase()] ?? null }, json: async () => a.body };
  } };
};
const YT = "https://www.youtube.com/oembed?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ&format=json";

test("addresses that are not addresses, or not https, are invalid; unknown sources are unsupported", () => {
  for (const bad of ["", "   ", "not a url", "http://example.com/a.mp4", "ftp://example.com/a.mp4"]) { const c = classifyVideoUrl(bad); assert.equal("result" in c && c.result.status, "invalid_url", bad); }
  for (const un of ["https://vimeo.com/123", "https://company.sharepoint.com/:v:/s/x", "https://example.com/page"]) { const c = classifyVideoUrl(un); assert.equal("result" in c && c.result.status, "unsupported_source", un); }
  assert.ok("parsed" in classifyVideoUrl("https://youtu.be/dQw4w9WgXcQ"));
});

test("YouTube: oEmbed 200 is verified with the title; 401/404 and network failure are not_verified", async () => {
  const ok = await checkVideoSource("https://youtu.be/dQw4w9WgXcQ", deps({ [YT]: { status: 200, body: { title: "A film" } } }));
  assert.deepEqual([ok.status, ok.source, ok.title], ["verified", "youtube", "A film"]);
  assert.equal((await checkVideoSource("https://youtu.be/dQw4w9WgXcQ", deps({ [YT]: { status: 401 } }))).status, "not_verified");
  assert.match((await checkVideoSource("https://youtu.be/dQw4w9WgXcQ", deps({ [YT]: { status: 404 } }))).message, /removed|typing/);
  assert.equal((await checkVideoSource("https://youtu.be/dQw4w9WgXcQ", deps({}))).status, "not_verified");
});

test("Google Drive is never claimed as verified and makes no request", async () => {
  const d = deps({ "*": { status: 200 } });
  const r = await checkVideoSource("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view", d);
  assert.deepEqual([r.status, r.source, d.calls.length], ["not_verified", "drive", 0]);
});

test("direct file: HEAD with a video type is verified; a web page or an error is not", async () => {
  const u = "https://cdn.example.com/film.mp4";
  const d = deps({ [u]: { status: 200, headers: { "content-type": "video/mp4" } } }, { "cdn.example.com": ["93.184.216.34"] });
  assert.equal((await checkVideoSource(u, d)).status, "verified"); assert.deepEqual(d.calls, [`HEAD ${u}`]);
  assert.match((await checkVideoSource(u, deps({ [u]: { status: 200, headers: { "content-type": "text/html; charset=utf-8" } } }))).message, /web page/);
  assert.equal((await checkVideoSource(u, deps({ [u]: { status: 404 } }))).status, "not_verified");
  assert.equal((await checkVideoSource(u, deps({ [u]: new Error("timeout") }))).status, "not_verified");
});

test("direct file: private and internal hosts are refused before any request, including through DNS and redirects", async () => {
  for (const u of ["https://127.0.0.1/a.mp4", "https://localhost/a.mp4", "https://10.0.0.5/a.mp4", "https://192.168.1.1/a.mp4", "https://169.254.169.254/a.mp4", "https://[::1]/a.mp4", "https://intranet/a.mp4", "https://files.internal/a.mp4", "https://cdn.example.com:8443/a.mp4"]) {
    const d = deps({ "*": { status: 200, headers: { "content-type": "video/mp4" } } });
    const r = await checkVideoSource(u, d); assert.notEqual(r.status, "verified", u); assert.equal(d.calls.length, 0, u);
  }
  const rebind = deps({ "*": { status: 200, headers: { "content-type": "video/mp4" } } }, { "evil.example.com": ["10.0.0.1"] });
  assert.equal((await checkVideoSource("https://evil.example.com/a.mp4", rebind)).status, "invalid_url"); assert.equal(rebind.calls.length, 0);
  const unknown = deps({ "*": { status: 200, headers: { "content-type": "video/mp4" } } }, {});
  assert.equal((await checkVideoSource("https://no-such-host.example.com/a.mp4", unknown)).status, "not_verified"); assert.equal(unknown.calls.length, 0); // a failed lookup is "could not check", not "wrong address"
  const hop = deps({ "https://cdn.example.com/a.mp4": { status: 302, headers: { location: "https://169.254.169.254/latest/a.mp4" } } }, { "cdn.example.com": ["93.184.216.34"] });
  assert.equal((await checkVideoSource("https://cdn.example.com/a.mp4", hop)).status, "not_verified"); assert.equal(hop.calls.length, 1);
});

test("direct file: a host that refuses HEAD is asked for one byte; public redirects are followed", async () => {
  const d = deps({ "https://a.example.com/v.webm": { status: 301, headers: { location: "https://b.example.com/v.webm" } }, "https://b.example.com/v.webm": { status: 405 } });
  const r = await checkVideoSource("https://a.example.com/v.webm", d);
  assert.deepEqual(d.calls, ["HEAD https://a.example.com/v.webm", "HEAD https://b.example.com/v.webm", "GET https://b.example.com/v.webm"]);
  assert.equal(r.status, "not_verified"); // the GET also answered 405
});

test("address ranges", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.1", "169.254.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "224.0.0.1"]) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "93.184.216.34", "2606:4700::1111"]) assert.equal(isPrivateAddress(ip), false, ip);
  assert.equal(isBlockedHost("2130706433"), true); assert.equal(isBlockedHost("cdn.example.com"), false);
});

test("a card cover works without a video; missing_cover is about the cover, not the video", () => {
  assert.equal(videoCoverState({ video_poster: "pic" }).missingCover, false);
  assert.equal(videoCoverState({ media: ["m1"] }).missingCover, false);
  assert.deepEqual(videoCoverState({ video_url: "https://youtu.be/dQw4w9WgXcQ" }), { cover: { kind: "youtube", id: "dQw4w9WgXcQ" }, missingCover: true });
  assert.equal(videoCoverState({ video_url: "https://cdn.example.com/a.mp4" }).cover.kind, "none");
  assert.equal(videoCoverState({ video_poster: "private-pic", video_url: "https://cdn.example.com/a.mp4" }, () => false).missingCover, true);
  assert.equal(MEDIA_COMPATIBILITY.length, 3);
});
