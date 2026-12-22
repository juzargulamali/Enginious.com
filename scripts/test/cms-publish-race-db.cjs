// REAL PostgreSQL race tests for ORDINARY client publication after activation (PR #29 review, finding 05).
// Question: can the permission check and the copy that is written come from different versions of the draft?
// Deterministic synchronisation (no sleeps for ordering): session H holds the publish advisory lock; session P starts cms_publish and is
// observed WAITING on that lock (pg_stat_activity); session E (editor) then edits the draft and commits; H releases; P resumes.
// Synthetic data, local throw-away database only.   bash scripts/test/db-reset.sh && node scripts/test/cms-publish-race-db.cjs
const { Client } = require("pg");
const cfg = { host: process.env.PGHOST || "/var/tmp/pgtest", port: Number(process.env.PGPORT || 54329), user: "postgres", database: "enginious_test" };
const A = "00000000-0000-0000-0000-00000000000a", E = "00000000-0000-0000-0000-00000000000e";
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log("FAIL", m, x ?? ""); } };
const mk = async () => { const c = new Client(cfg); await c.connect(); return c; };
const claims = (c, role, uid) => c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role })]);
async function as(c, role, uid) { await c.query("begin"); await claims(c, role, uid); await c.query(`set local role ${role}`); }
const LOCK = "select pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0))";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntilWaiting(su, pid) { for (let i = 0; i < 400; i++) { const r = await su.query("select wait_event_type t, wait_event e from pg_stat_activity where pid=$1", [pid]); if (r.rows[0]?.t === "Lock" && r.rows[0]?.e === "advisory") return true; await sleep(25); } return false; }

(async () => {
  const su = await mk();
  await su.query(`insert into auth.users (id,email) values ('${A}','admin@test.local'),('${E}','editor@test.local') on conflict do nothing`);
  await su.query(`insert into public.cms_roles (user_id,role,email) values ('${A}','administrator','admin@test.local'),('${E}','editor','editor@test.local') on conflict do nothing`);
  await su.query("insert into public.cms_type_adoption (type) values ('client') on conflict do nothing");   // Clients are ACTIVE: ordinary publishing
  let n = 0;
  const seed = async (data) => { n++; const r = await su.query("insert into public.content_items (type,slug,title,draft) values ('client',$1,$2,$3::jsonb) returning id", ["race-" + n, "Race " + n, JSON.stringify(data)]); return r.rows[0].id; };
  const state = async (id) => {
    const it = (await su.query("select version, published_version, status, draft from public.content_items where id=$1", [id])).rows[0];
    const pub = (await su.query("select version, data, title from public.content_published where item_id=$1", [id])).rows[0] ?? null;
    const revs = (await su.query("select version, data from public.content_revisions where item_id=$1 and kind='published' order by id", [id])).rows;
    const audit = Number((await su.query("select count(*) n from public.cms_audit")).rows[0].n);
    return { it, pub, revs, audit };
  };
  // One run: P = publisher session (role, uid); the editor changes the draft with `patch` while P is paused at the lock.
  async function race(id, patch, who = [E, "authenticated"]) {
    const H = await mk(), P = await mk(), W = await mk();
    await H.query("begin"); await H.query(LOCK);                                   // H holds the publish lock
    const pid = (await P.query("select pg_backend_pid() p")).rows[0].p;
    await as(P, "authenticated", who[0]);
    const pub = P.query("select public.cms_publish($1) r", [id]).then(() => ({ ok: true }), (e) => ({ ok: false, msg: e.message, code: e.code }));
    ok(await waitUntilWaiting(su, pid), "publisher is paused at the lock");       // synchronisation point, observed not assumed
    await as(W, "authenticated", E);                                              // the editor commits a change WHILE the publisher waits
    await W.query("update public.content_items set draft = draft || $2::jsonb where id=$1", [id, JSON.stringify(patch)]);
    await W.query("commit");
    await H.query("commit");                                                      // release: publisher resumes
    const r = await pub; await P.query(r.ok ? "commit" : "rollback"); await H.end(); await P.end(); await W.end();
    return r;
  }
  const publicHas = (s, k) => s.pub && s.pub.data && Object.prototype.hasOwnProperty.call(s.pub.data, k);

  // ---------- 1. fresh draft, name permission withdrawn while the publisher waits
  let id = await seed({ _display_approved: true });
  let r = await race(id, { _display_approved: false });
  let s = await state(id);
  ok(!r.ok && /permission to show this client/.test(r.msg ?? ""), "1 name permission withdrawn mid-publish: publication refused", JSON.stringify({ r, pub: s.pub && s.pub.version }));
  ok(s.pub === null && s.revs.length === 0, "1 nothing public and no published revision", JSON.stringify(s.pub));
  // ---------- 2. already live, pending edit; permission withdrawn mid-publish -> the live copy must stay the previous approved version
  id = await seed({ _display_approved: true, industry: "v1" });
  const first = await (async () => { const c = await mk(); await as(c, "authenticated", E); await c.query("select public.cms_publish($1)", [id]); await c.query("commit"); await c.end(); })();
  const liveBefore = await state(id);
  await su.query("update public.content_items set draft = draft || '{\"industry\":\"v2 pending\"}' where id=$1", [id]);
  r = await race(id, { _display_approved: false });
  s = await state(id);
  ok(!r.ok, "2 live record with a pending edit: publication refused when permission is withdrawn mid-publish", JSON.stringify(r));
  ok(s.pub && s.pub.version === liveBefore.pub.version && s.pub.data.industry === "v1", "2 the live copy is still the previous approved version", JSON.stringify(s.pub));
  ok(s.revs.length === liveBefore.revs.length, "2 no new published revision");
  ok(s.it.draft._display_approved === false, "2 the latest draft (editor's change) is kept");
  // ---------- 3. dark-only logo: approval withdrawn mid-publish
  id = await seed({ _display_approved: true, logo_dark: "media-x", _logo_approved: true });
  r = await race(id, { _logo_approved: false }); s = await state(id);
  ok(!r.ok && /Logo use approved/.test(r.msg ?? "") && s.pub === null, "3 dark-only logo: approval withdrawn mid-publish is refused, nothing public", JSON.stringify({ r, pub: s.pub }));
  // ---------- 4a. relationship approval withdrawn; 4b. wording cleared
  id = await seed({ _display_approved: true, relationship: "direct", _relationship_approved: true, attribution: "Approved wording" });
  r = await race(id, { _relationship_approved: false }); s = await state(id);
  ok(!r.ok && s.pub === null, "4a relationship approval withdrawn mid-publish: refused, nothing public", JSON.stringify({ r, pub: s.pub }));
  id = await seed({ _display_approved: true, relationship: "agency", _relationship_approved: true, attribution: "Approved wording" });
  r = await race(id, { attribution: "" }); s = await state(id);
  ok(!r.ok && s.pub === null, "4b approved wording cleared mid-publish: refused, nothing public", JSON.stringify({ r, pub: s.pub }));
  // ---------- 5. a harmless concurrent edit: whatever is published must be a version that was checked, and equal the draft at that version
  id = await seed({ _display_approved: true, industry: "a" });
  r = await race(id, { industry: "b" }); s = await state(id);
  ok(r.ok && s.pub && s.pub.version === s.it.version && s.pub.data.industry === "b", "5 harmless concurrent edit: published copy equals the latest draft version", JSON.stringify({ r, pv: s.pub && s.pub.version, v: s.it.version }));
  ok(s.revs.at(-1).version === s.pub.version && s.revs.at(-1).data.industry === "b", "5 published revision is the same version as the public copy");
  // ---------- 6. the administrator path (same function) behaves the same
  id = await seed({ _display_approved: true });
  r = await race(id, { _display_approved: false }, [A, "authenticated"]); s = await state(id);
  ok(!r.ok && s.pub === null, "6 administrator publishing: same refusal");
  // ---------- 7. consistent lock order, no deadlock, no partial writes: publish racing unpublish/archive of a referenced record and an edit
  const ids = []; for (let i = 0; i < 4; i++) ids.push(await seed({ _display_approved: true }));
  const jobs = ids.flatMap((x, i) => [
    (async () => { const c = await mk(); await as(c, "authenticated", E); try { await c.query("select public.cms_publish($1)", [x]); await c.query("commit"); return "pub"; } catch (e) { await c.query("rollback"); return e.code ?? e.message; } finally { await c.end(); } })(),
    (async () => { const c = await mk(); await as(c, "authenticated", E); try { await c.query("update public.content_items set draft = draft || '{\"industry\":\"x\"}' where id=$1", [x]); await c.query("commit"); return "edit"; } catch (e) { await c.query("rollback"); return e.code ?? e.message; } finally { await c.end(); } })(),
    (async () => { const c = await mk(); await as(c, "authenticated", A); try { await c.query("select public.cms_unpublish($1)", [x]); await c.query("commit"); return "unpub"; } catch (e) { await c.query("rollback"); return e.code ?? e.message; } finally { await c.end(); } })(),
  ]);
  const outcomes = await Promise.all(jobs);
  ok(!outcomes.includes("40P01"), "7 no deadlock between publish, edit and unpublish across 4 records x 3 sessions", outcomes.join());
  for (const x of ids) { const st = await state(x); ok(!st.pub || st.pub.version <= st.it.version && (st.it.status === "published") === !!st.pub, "7 no partial write: public copy exists exactly when status is published", JSON.stringify({ s: st.it.status, p: !!st.pub })); }
  console.log(`\n${pass} passed, ${fail} failed`); await su.end(); process.exit(fail ? 1 : 0);
})();
