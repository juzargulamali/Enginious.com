import { test } from "node:test";
import assert from "node:assert/strict";
import { indexingDecision, parsePublicOrigin, renderingOrigin } from "./indexing-policy";

const OK = "https://www.example.org";
const open = { ALLOW_INDEXING: "true", VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: OK };

test("valid public origins are accepted and normalised", () => {
  for (const [raw, want] of [[OK, OK], ["https://www.example.org/", OK], ["  HTTPS://WWW.Example.ORG  ", OK], ["https://enginious.ae", "https://enginious.ae"], ["https://www.enginious.ae", "https://www.enginious.ae"], ["https://xn--mgbaam7a8h.example.org", "https://xn--mgbaam7a8h.example.org"],
    // lookalikes of a blocked suffix are different names and stay valid
    ["https://notvercel.app", "https://notvercel.app"], ["https://vercel.app.example.com", "https://vercel.app.example.com"], ["https://my-vercel.app", "https://my-vercel.app"], ["https://localhost.example.com", "https://localhost.example.com"]] as const)
    assert.equal(parsePublicOrigin(raw), want, raw);
});

test("malformed, private, local and deployment origins are rejected", () => {
  const bad = [undefined, null, "", "   ", "not a URL", "www.example.org", "//www.example.org", "https:www.example.org", "https://", "http://www.example.org", "ftp://www.example.org",
    "https://user@www.example.org", "https://user:pass@www.example.org", "https://www.example.org:443", "https://www.example.org:8443", "https://www.example.org/path", "https://www.example.org//",
    "https://www.example.org/?", "https://www.example.org?x=1", "https://www.example.org/#", "https://www.example.org#top", "https://www.example.org.", "https://www.exa mple.org", "https://www.example.org\\@evil.example.com",
    "https://demo.vercel.app", "https://demo.vercel.app.", "https://vercel.app", "https://a.b.vercel.app", "https://DEMO.VERCEL.APP", "https://demo.vercel.dev", "https://demo.now.sh",
    "https://localhost", "https://localhost.", "https://app.localhost", "https://printer.local", "https://cms.internal", "https://intranet", "https://site.test", "https://site.example", "https://site.invalid", "https://x.onion", "https://1.168.192.in-addr.arpa",
    "https://127.0.0.1", "https://10.0.0.5", "https://192.168.1.10", "https://172.16.0.1", "https://169.254.169.254", "https://8.8.8.8", "https://0x7f.1", "https://2130706433", "https://[::1]", "https://[fd00::1]", "https://[2001:db8::1]",
    "https://-bad.example.org", "https://bad-.example.org", "https://exa_mple.org", "https://www.example.c", "https://www.example.123", "https://مثال.example.org"];
  for (const raw of bad) assert.equal(parsePublicOrigin(raw as string), null, String(raw));
});

test("indexing opens only with exact opt-in, explicit production and a valid origin", () => {
  assert.deepEqual(indexingDecision(open), { allowed: true, origin: OK, reason: "open" });
  for (const v of [undefined, "", "TRUE", "True", "1", "yes", " true", "true ", "false"]) assert.equal(indexingDecision({ ...open, ALLOW_INDEXING: v }).reason, "no-opt-in", String(v));
  for (const v of [undefined, "", "preview", "development", "Production", "PRODUCTION", "prod", "staging", " production"]) assert.equal(indexingDecision({ ...open, VERCEL_ENV: v }).reason, "not-production", String(v));
  for (const v of [undefined, "", "not a URL", "https://demo.vercel.app.", "https://localhost", "https://enginious-com.vercel.app", "http://www.example.org"]) { const d = indexingDecision({ ...open, NEXT_PUBLIC_SITE_URL: v }); assert.equal(d.allowed, false, String(v)); assert.equal(d.origin, null); assert.equal(d.reason, "no-public-origin"); }
  assert.equal(indexingDecision({}).allowed, false);
  // NODE_ENV is not part of the rule at all
  assert.equal(indexingDecision({ ...open, VERCEL_ENV: undefined, NODE_ENV: "production" } as never).allowed, false);
});

test("the rendering base never throws and never becomes a public origin", () => {
  const cases: [Record<string, string | undefined>, string][] = [
    [{}, "http://localhost:3000"], [{ NEXT_PUBLIC_SITE_URL: "not a URL" }, "http://localhost:3000"], [{ NEXT_PUBLIC_SITE_URL: "not a URL", VERCEL_URL: "enginious-abc.vercel.app" }, "https://enginious-abc.vercel.app"],
    [{ NEXT_PUBLIC_SITE_URL: "https://localhost" }, "http://localhost:3000"], [{ NEXT_PUBLIC_SITE_URL: "https://demo.vercel.app.", VERCEL_URL: "x.vercel.app" }, "https://x.vercel.app"],
    [{ VERCEL_URL: "bad host/../x" }, "http://localhost:3000"], [{ VERCEL_URL: "user@evil.example.com" }, "http://localhost:3000"], [{ VERCEL_URL: "x.vercel.app." }, "http://localhost:3000"],
    [{ NEXT_PUBLIC_SITE_URL: OK, VERCEL_URL: "x.vercel.app" }, OK]];
  for (const [env, want] of cases) { const got = renderingOrigin(env); assert.equal(got, want, JSON.stringify(env)); assert.doesNotThrow(() => new URL(got)); if (want !== OK) assert.equal(parsePublicOrigin(got), null, "a fallback host must not pass as a public origin"); }
});
