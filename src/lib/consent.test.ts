import test from "node:test";
import assert from "node:assert/strict";
import { CONSENT_KEY, isAllowedAnalyticsSrc, readConsent, sanitizeEventProps, writeConsent } from "./consent.ts";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

test("consent defaults to unset and only 'granted' enables optional scripts", () => {
  const s = mem();
  assert.equal(readConsent(s), "unset");
  writeConsent("denied", s); assert.equal(readConsent(s), "denied");
  writeConsent("granted", s); assert.equal(readConsent(s), "granted");
  s.setItem(CONSENT_KEY, "yes please"); assert.equal(readConsent(s), "unset");
});

test("blocked storage means no consent", () => {
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.equal(readConsent(broken), "unset");
  assert.doesNotThrow(() => writeConsent("granted", broken));
});

test("analytics script must be https (or local http)", () => {
  assert.equal(isAllowedAnalyticsSrc("https://analytics.example/script.js"), true);
  assert.equal(isAllowedAnalyticsSrc("http://127.0.0.1:9999/a.js"), true);
  for (const bad of ["http://analytics.example/a.js", "javascript:alert(1)", "data:text/javascript,1", "//cdn.example/a.js", "", undefined]) assert.equal(isAllowedAnalyticsSrc(bad as string), false, String(bad));
});

test("event properties never carry personal data", () => {
  const clean = sanitizeEventProps({ technology: "tri-helix", region: "ksa", step: 2, email: "a@b.co", user_name: "Ann", message: "hello", contact: "someone@example.com", phone: "+971 4 251 5127", note: "call 0501234567", free: "x".repeat(80), reference: "ENQ-ABCDEFGH" });
  assert.deepEqual(clean, { technology: "tri-helix", region: "ksa", step: 2 });
});

test("event map: only mapped events and their allowed properties leave the browser", async () => {
  const { eventPayload, EVENT_MAP, firstTime } = await import("./consent.ts");
  assert.deepEqual(Object.keys(EVENT_MAP).sort(), ["brief_add", "brief_review", "enquiry_success", "finder_completed", "project_view", "regional_cta"]);
  assert.equal(eventPayload("page_secret", { a: 1 }), null, "an event that is not on the map is not sent");
  assert.deepEqual(eventPayload("regional_cta", { region: "ksa", email: "a@b.test", extra: "x" }), { name: "regional_cta", props: { region: "ksa" } });
  assert.deepEqual(eventPayload("regional_cta", { region: "mars" })!.props, {}, "a value outside the allowed list is dropped");
  assert.deepEqual(eventPayload("project_view", { project: "global-health-exhibition-2025" })!.props, { project: "global-health-exhibition-2025" });
  assert.deepEqual(eventPayload("project_view", { project: "https://x.test/work/a?utm=1" })!.props, {}, "a raw URL is never a slug");
  assert.deepEqual(eventPayload("project_view", { project: "Free text typed by a visitor" })!.props, {});
  const ok = eventPayload("enquiry_success", { form: "project-brief", region: "uae", technologies: 14, with_project: true, reference: "ENQ-ABCDEFGH", name: "A Person", message: "hello", submissionId: "x" })!;
  assert.deepEqual(ok.props, { form: "project-brief", region: "uae", technologies: 14, with_project: true }, "no reference number, name, message or submission id");
  assert.deepEqual(eventPayload("enquiry_success", { technologies: 4000 })!.props, {}, "a count outside 0 to 100 is dropped");
  assert.deepEqual(eventPayload("finder_completed", { state: "matches", results: 6, answers: "exhibition, 4 x 3 m" })!.props, { state: "matches", results: 6 }, "the visitor's answers are never sent");
  assert.equal(firstTime("enquiry:1"), true); assert.equal(firstTime("enquiry:1"), false, "an enquiry is counted once");
});

test("dispatch boundary: needs a configured provider AND granted consent; a failing provider never throws into the caller", async () => {
  const { dispatchEvent } = await import("./consent");
  const calls: unknown[][] = []; const sink = (...a: unknown[]) => { calls.push(a); };
  const base = { enabled: true, consent: "granted" as const, sink, name: "brief_add", props: { technology: "tri-helix", email: "a@b.co", note: "free text" } };
  assert.equal(dispatchEvent(base), true);
  assert.deepEqual(calls, [["brief_add", { technology: "tri-helix" }]]);
  calls.length = 0;
  assert.equal(dispatchEvent({ ...base, enabled: false }), false, "no provider configured: a global callback is not called");
  assert.equal(dispatchEvent({ ...base, consent: "denied" }), false);
  assert.equal(dispatchEvent({ ...base, consent: "unset" }), false);
  assert.equal(dispatchEvent({ ...base, sink: undefined }), false, "provider script missing or blocked");
  assert.equal(dispatchEvent({ ...base, sink: "not a function" }), false);
  assert.equal(dispatchEvent({ ...base, name: "made_up_event" }), false);
  assert.equal(calls.length, 0);
  assert.doesNotThrow(() => dispatchEvent({ ...base, sink: () => { throw new Error("provider failure"); } }));
  let unhandled = 0; const onUnhandled = () => { unhandled++; }; process.on("unhandledRejection", onUnhandled);
  assert.doesNotThrow(() => dispatchEvent({ ...base, sink: () => Promise.reject(new Error("provider rejected")) }));
  await new Promise((r) => setTimeout(r, 20)); process.off("unhandledRejection", onUnhandled);
  assert.equal(unhandled, 0, "a rejecting provider leaves no unhandled rejection");
  assert.doesNotThrow(() => dispatchEvent({ ...base, props: Object.create({ get technology() { throw new Error("hostile props"); } }) }));
});
