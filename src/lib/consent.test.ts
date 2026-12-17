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

// A small stand-in for the page: the visitor's choice, and a provider whose function appears when its script "loads".
const model = async (opts: { enabled?: boolean } = {}) => {
  const { createTracker } = await import("./consent");
  const state: { consent: "granted" | "denied" | "unset"; sink: unknown } = { consent: "granted", sink: undefined };
  const got: [string, unknown][] = [];
  const t = createTracker({ enabled: opts.enabled ?? true, consent: () => state.consent, sink: () => state.sink });
  const choose = (c: "granted" | "denied") => { state.consent = c; t.consentChanged(c); };
  const load = (sink: unknown = (n: string, p: unknown) => { got.push([n, p]); }) => { state.sink = sink; t.providerLoaded(true); };
  return { t, state, got, choose, load };
};

test("queue: the reviewer's sequence (grant, queue, withdraw, re-grant, provider loads) delivers nothing old", async () => {
  const m = await model();
  m.t.track("finder_completed", { state: "matches", results: 3 });
  assert.equal(m.t.size(), 1, "queued while the provider is still loading");
  m.choose("denied");
  assert.equal(m.t.size(), 0, "withdrawal clears the queue immediately");
  m.choose("granted");
  assert.equal(m.t.size(), 0, "re-granting does not restore it");
  m.load();
  assert.deepEqual(m.got, [], "the event queued before the withdrawal is never delivered");
});

test("queue: new events after re-grant work normally, queued or direct, each delivered once", async () => {
  const m = await model();
  m.t.track("project_view", { project: "old-one" });
  m.choose("denied"); m.choose("granted");
  m.t.track("brief_add", { technology: "tri-helix" });        // provider still loading: queued in the new consent period
  m.load();
  assert.deepEqual(m.got, [["brief_add", { technology: "tri-helix" }]]);
  m.t.track("brief_add", { technology: "holofan" });           // provider present: direct
  assert.deepEqual(m.got.map((g) => g[0]), ["brief_add", "brief_add"]);
  m.t.providerLoaded(true); m.t.providerLoaded(true);          // a second "load" must not replay anything
  assert.equal(m.got.length, 2, "no duplicate delivery");
});

test("queue: withdrawal while the provider loads is respected, also when only storage changed (no consentChanged call)", async () => {
  const a = await model();
  a.t.track("project_view", { project: "p" }); a.choose("denied"); a.load();
  assert.deepEqual(a.got, []);
  a.t.track("brief_add", { technology: "x" });
  assert.deepEqual(a.got, [], "still withdrawn: nothing is sent although the provider is now loaded");
  const b = await model();
  b.t.track("project_view", { project: "p" }); b.t.track("brief_add", { technology: "x" });
  b.state.consent = "denied";                                  // changed elsewhere; this page was not told
  b.load();
  assert.deepEqual(b.got, [], "consent is read again at delivery");
  b.state.consent = "granted"; b.t.providerLoaded(true);
  assert.deepEqual(b.got, [], "and the dropped events do not come back");
  const c = await model();
  c.t.track("project_view", { project: "p" }); c.state.consent = "denied"; c.t.track("brief_add", { technology: "x" });
  assert.equal(c.t.size(), 0, "any call that sees a withdrawal empties the queue");
});

test("queue: bounded, dropped when the script fails, inert without a provider, and failures never reach the caller", async () => {
  const m = await model();
  for (let i = 0; i < 50; i++) m.t.track("brief_add", { technology: "t" + i });
  assert.equal(m.t.size(), 20);
  m.t.providerLoaded(false);
  assert.equal(m.t.size(), 0, "script failed to load: queue dropped");
  m.load(); assert.deepEqual(m.got, []);
  const off = await model({ enabled: false });
  off.state.sink = () => { throw new Error("must never be called"); };
  assert.doesNotThrow(() => off.t.track("brief_add", { technology: "x" })); assert.equal(off.t.size(), 0);
  const bad = await model();
  bad.t.track("brief_add", { technology: "a" }); bad.t.track("brief_add", { technology: "b" });
  let calls = 0;
  assert.doesNotThrow(() => bad.load(() => { calls++; throw new Error("provider failure"); }));
  assert.equal(calls, 2, "each queued event was offered once; the failure of one did not stop or repeat the others");
  assert.doesNotThrow(() => bad.t.track("brief_add", { technology: "c" }));
  let unhandled = 0; const on = () => { unhandled++; }; process.on("unhandledRejection", on);
  bad.state.sink = () => Promise.reject(new Error("provider rejected"));
  assert.doesNotThrow(() => bad.t.track("brief_add", { technology: "d" }));
  await new Promise((r) => setTimeout(r, 20)); process.off("unhandledRejection", on);
  assert.equal(unhandled, 0);
  const hostile = (await import("./consent")).createTracker({ enabled: true, consent: () => { throw new Error("storage blocked"); }, sink: () => undefined });
  assert.doesNotThrow(() => { hostile.track("brief_add", { technology: "x" }); hostile.providerLoaded(true); });
});
