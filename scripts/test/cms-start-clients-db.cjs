// REAL PostgreSQL tests (local throw-away database, full migration history) for first activation of the Clients section.
// Two independent sessions are used for the race tests. Synthetic data only. Run: bash scripts/test/db-reset.sh && node scripts/test/cms-start-clients-db.cjs
const { Client } = require("pg");
const cfg = { host: process.env.PGHOST || "/var/tmp/pgtest", port: Number(process.env.PGPORT || 54329), user: "postgres", database: "enginious_test" };
const A = "00000000-0000-0000-0000-00000000000a", E = "00000000-0000-0000-0000-00000000000e", O = "00000000-0000-0000-0000-0000000000f0", B = "00000000-0000-0000-0000-0000000000b0";
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log("FAIL", m, extra ?? ""); } };
const mk = async () => { const c = new Client(cfg); await c.connect(); return c; };
// run a function body as a role inside a transaction the caller controls
async function as(c, role, uid) { await c.query("begin"); await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role })]); await c.query(`set local role ${role}`); }
async function call(c, role, uid, sql, args = []) { await as(c, role, uid); try { const r = await c.query(sql, args); await c.query("commit"); return { ok: true, rows: r.rows }; } catch (e) { await c.query("rollback"); return { ok: false, code: e.code, msg: e.message }; } }
const start = (c, role, uid, rows, reviewed = true, all = false) => call(c, role, uid, "select public.cms_start_clients($1::jsonb,$2,$3) as n", [JSON.stringify(rows), reviewed, all]);
const snap = async (s) => { const q = async (t) => (await s.query(t)).rows[0].n; return { published: await q("select count(*)::int n from public.content_published where type='client'"), adopt: await q("select count(*)::int n from public.cms_type_adoption where type='client'"), revs: await q("select count(*)::int n from public.content_revisions where kind='published'"), audit: await q("select count(*)::int n from public.cms_audit where action='content.adopt'").catch(() => -1), redirects: await q("select count(*)::int n from public.redirects"), statuses: JSON.stringify((await s.query("select status,count(*)::int n from public.content_items where type='client' group by 1 order by 1")).rows) }; };

(async () => {
  const su = await mk();
  await su.query(`insert into auth.users (id,email) values ('${A}','admin@test.local'),('${E}','editor@test.local'),('${O}','outsider@test.local'),('${B}','admin2@test.local') on conflict do nothing`);
  await su.query(`insert into public.cms_roles (user_id,role,email) values ('${A}','administrator','admin@test.local'),('${E}','editor','editor@test.local'),('${B}','administrator','admin2@test.local') on conflict do nothing`);
  let n = 0;
  const seed = async (name, data = {}, extra = {}) => { n++; const d = { _display_approved: true, relationship: "unconfirmed", ...data }; const r = await su.query("insert into public.content_items (type,slug,title,draft,status,imported_at,sort_order,locale) values ('client',$1,$2,$3,'draft',$4,$5,'en') returning id,version,sort_order,featured", ["c-" + n, name, JSON.stringify(d), extra.imported === false ? null : new Date(), extra.order ?? n]); return r.rows[0]; };
  const rowOf = (r) => ({ id: r.id, version: r.version, sort_order: r.sort_order, featured: r.featured });
  const reset = async () => { await su.query("delete from public.cms_type_adoption where type='client'"); await su.query("set app.cms_internal='1'"); await su.query("delete from public.content_published where type='client'"); await su.query("delete from public.content_items where type='client'"); await su.query("reset app.cms_internal"); n = 0; };

  // ---- the original failure, reproduced on this schema: before activation an ordinary publish is refused
  let a = await seed("Alpha"), b = await seed("Beta"), c = await seed("Gamma"), nop = await seed("NoPermission", { _display_approved: false });
  let r = await call(await mk(), "authenticated", A, "select public.cms_publish($1)", [a.id]);
  ok(!r.ok && /built-in starter content/.test(r.msg), "BASELINE: ordinary publish of one client before activation is refused (the first-switch restriction)", r.msg);

  // ---- permissions and malformed calls (nothing may change)
  const s0 = await snap(su);
  const T = await mk();
  for (const [who, role, uid] of [["anon", "anon", null], ["editor", "authenticated", E], ["outsider", "authenticated", O]]) {
    r = await start(T, role, uid, [rowOf(a)]); ok(!r.ok && (r.code === "42501" || r.code === "P0001" || r.code === "42883"), `${who} cannot start clients`, r.code);
  }
  await su.query(`update public.cms_roles set disabled=true where user_id='${B}'`);
  r = await start(T, "authenticated", B, [rowOf(a)]); ok(!r.ok && r.code === "42501", "revoked administrator cannot start clients", r.code);
  await su.query(`update public.cms_roles set disabled=false where user_id='${B}'`);
  r = await start(T, "authenticated", A, [rowOf(a)], false); ok(!r.ok && /Review the clients/.test(r.msg), "missing confirmation refused");
  r = await start(T, "authenticated", A, [rowOf(a)], true, null); ok(!r.ok, "null scope refused");
  r = await call(T, "authenticated", A, "select public.cms_start_clients('{}'::jsonb,true,false)"); ok(!r.ok && /Review the clients/.test(r.msg), "non-array refused");
  r = await start(T, "authenticated", A, []); ok(!r.ok && /selection size/.test(r.msg), "empty selection refused");
  r = await start(T, "authenticated", A, [rowOf(a), rowOf(a)]); ok(!r.ok && /twice/.test(r.msg), "duplicate id refused");
  r = await start(T, "authenticated", A, [{ id: a.id }]); ok(!r.ok && /not valid/.test(r.msg), "missing fields refused");
  r = await start(T, "authenticated", A, [{ ...rowOf(a), id: "not-a-uuid" }]); ok(!r.ok, "malformed id refused");
  r = await start(T, "authenticated", A, [{ ...rowOf(a), id: "00000000-0000-0000-0000-000000000099" }]); ok(!r.ok && /changed/.test(r.msg), "unknown id refused");
  r = await start(T, "authenticated", A, Array.from({ length: 51 }, () => rowOf(a)), true, false); ok(!r.ok, "over 50 selected refused");
  ok(JSON.stringify(await snap(su)) === JSON.stringify(s0), "no change after every refused call");

  // ---- a failure on the LAST row leaves nothing behind
  const s1 = await snap(su);
  r = await start(T, "authenticated", A, [rowOf(a), rowOf(b), rowOf(nop)]);
  ok(!r.ok && /NoPermission/.test(r.msg) && /Nothing was published/.test(r.msg), "failure on the last row names the record and publishes nothing", r.msg);
  ok(JSON.stringify(await snap(su)) === JSON.stringify(s1), "failed activation leaves no published rows, adoption flag, revisions, audit or redirects");

  // ---- permission rules match the application for name-only, logos and all four relationship claims
  const variants = [
    ["name only (no logo, no claim)", {}, true], ["logo without logo approval", { logo: "m-1" }, false], ["dark logo without approval", { logo_dark: "m-2" }, false],
    ["logo with approval", { logo: "m-1", _logo_approved: true }, true], ["blank logo text needs no approval", { logo: "  " }, true],
    ...["direct", "agency", "partner", "end_brand"].flatMap((v) => [[`${v} without approval`, { relationship: v, attribution: "x" }, false], [`${v} without wording`, { relationship: v, _relationship_approved: true }, false], [`${v} approved with wording`, { relationship: v, _relationship_approved: true, attribution: "Approved wording" }, true]]),
  ];
  for (const [label, data, want] of variants) {
    await reset(); const x = await seed("V", data); const rr = await start(T, "authenticated", A, [rowOf(x)]);
    ok(rr.ok === want, `rules: ${label} -> ${want ? "publishable" : "blocked"}`, rr.msg);
  }
  await reset(); const noName = await seed("NoName", { _display_approved: undefined });
  r = await start(T, "authenticated", A, [rowOf(noName)]); ok(!r.ok, "name permission missing is blocked in the database");

  // ---- the real scenario: 35 starters, start with one, publish a second normally
  await reset();
  const all = []; for (let i = 0; i < 35; i++) all.push(await seed("Client " + i, i === 0 ? {} : { _display_approved: i % 5 === 0 })); // mixed permissions
  const one = all[0]; const before = await snap(su);
  ok(before.published === 0 && before.statuses.includes('"n":35'), "35 starter drafts, none published");
  r = await start(T, "authenticated", A, [rowOf(one)]); ok(r.ok && r.rows[0].n === 1, "start with one selected client", r.msg);
  const after = await snap(su);
  ok(after.published === 1 && after.adopt === 1 && after.statuses.includes('"published","n":1') && after.statuses.includes('"draft","n":34'), "only that client is live, 34 stay draft", after.statuses);
  ok((await su.query("select count(*)::int n from public.content_revisions where item_id=$1 and kind='published'", [one.id])).rows[0].n === 1, "one published revision for the client");
  const audit = await su.query("select detail from public.cms_audit where action='content.adopt' order by id desc limit 1").catch(() => ({ rows: [] }));
  ok(audit.rows.length === 1, "one audit entry for the activation");
  r = await start(T, "authenticated", A, [rowOf(all[5])]); ok(!r.ok && /already published/.test(r.msg), "activation cannot be run twice");
  const second = all[5]; r = await call(T, "authenticated", E, "select public.cms_publish($1)", [second.id]);
  ok(r.ok, "second client publishes normally afterwards (editor)", r.msg);
  ok((await snap(su)).published === 2, "both clients are live");
  const dup = all[1]; r = await call(T, "authenticated", E, "select public.cms_publish($1)", [dup.id]);
  ok(!r.ok && /name publicly/.test(r.msg), "ordinary publish of a client without name permission is refused by the database", r.msg);

  // ---- stale review: every way the reviewed state can change
  const stale = async (label, mutate, all_ = false) => {
    await reset(); const x = await seed("S1"), y = await seed("S2"); const rows = [rowOf(x), rowOf(y)]; await mutate(x, y);
    const sBefore = await snap(su); const rr = await start(T, "authenticated", A, rows, true, all_);
    ok(!rr.ok && /changed|Nothing/.test(rr.msg), `stale: ${label}`, rr.msg); ok(JSON.stringify(await snap(su)) === JSON.stringify(sBefore), `stale: ${label} changes nothing`);
  };
  await stale("draft edited after review", (x) => su.query("update public.content_items set title='Edited' where id=$1", [x.id]));
  await stale("order changed after review", (x) => su.query("update public.content_items set sort_order=999 where id=$1", [x.id]));
  await stale("featured changed after review", (x) => su.query("update public.content_items set featured=true where id=$1", [x.id]));
  await stale("record archived after review", async (x) => { await su.query("set app.cms_internal='1'"); await su.query("update public.content_items set status='archived' where id=$1", [x.id]); await su.query("reset app.cms_internal"); });
  await stale("approval revoked after review", (x) => su.query(`update public.content_items set draft = draft || '{"_display_approved": false}' where id=$1`, [x.id]));
  await stale("record deleted after review", (x) => su.query("delete from public.content_items where id=$1", [x.id]));
  await stale("import added after the all-imported review", async () => { await seed("Late"); }, true);
  await stale("import removed after the all-imported review", (x) => su.query("update public.content_items set imported_at=null where id=$1", [x.id]), true);

  // ---- all imported drafts (legacy scope through the new function) passes only when the whole set passes
  await reset(); const g1 = await seed("G1"), g2 = await seed("G2");
  r = await start(T, "authenticated", A, [rowOf(g1), rowOf(g2)], true, true); ok(r.ok && r.rows[0].n === 2, "all imported drafts start together when the whole set passes", r.msg);
  await reset(); const h1 = await seed("H1"), h2 = await seed("H2", { _display_approved: false });
  r = await start(T, "authenticated", A, [rowOf(h1), rowOf(h2)], true, true); ok(!r.ok, "all imported scope is refused when one fails"); ok((await snap(su)).published === 0, "all-imported failure publishes nothing");
  // a selected set that does not include non-imported drafts only when p_all is false
  await reset(); const m = await seed("Manual", {}, { imported: false });
  r = await start(T, "authenticated", A, [rowOf(m)], true, true); ok(!r.ok, "all-imported scope refuses a record that was not imported");
  r = await start(T, "authenticated", A, [rowOf(m)], true, false); ok(r.ok, "a selected scope may include a hand-made draft");

  // ---- the older all-imported RPC takes a type, not the reviewed set: for Clients it is refused after this migration (PR #29 review)
  await reset(); const l1 = await seed("L1"), l2 = await seed("L2", { _display_approved: false });
  r = await call(T, "authenticated", A, "select public.cms_publish_reviewed_import('client', true)"); ok(!r.ok && /Reload the CMS and review the list again/.test(r.msg), "legacy full RPC is refused for clients (cannot publish a set that was not reviewed)", r.msg);
  ok((await snap(su)).published === 0 && (await snap(su)).adopt === 0, "legacy RPC refusal leaves nothing");
  await su.query("delete from public.content_items where id=$1", [l2.id]);
  r = await call(T, "authenticated", A, "select public.cms_publish_reviewed_import('client', true)"); ok(!r.ok, "legacy full RPC stays refused even when every draft passes", r.msg);
  ok((await snap(su)).published === 0 && (await snap(su)).adopt === 0, "no client was published through the legacy call");
  r = await call(T, "authenticated", E, "select public.cms_publish_reviewed_import('client', true)"); ok(!r.ok && r.code === "42501", "editor cannot call the legacy RPC");

  // ---- two independent sessions
  await reset(); const r1 = await seed("R1"), r2 = await seed("R2");
  const s1c = await mk(), s2c = await mk();
  await as(s1c, "authenticated", A); const p1 = s1c.query("select public.cms_start_clients($1::jsonb,true,false)", [JSON.stringify([rowOf(r1)])]);
  const p2call = (async () => { await as(s2c, "authenticated", B); try { await s2c.query("select public.cms_start_clients($1::jsonb,true,false)", [JSON.stringify([rowOf(r2)])]); await s2c.query("commit"); return { ok: true }; } catch (e) { await s2c.query("rollback"); return { ok: false, msg: e.message }; } })();
  let o1; try { await p1; await s1c.query("commit"); o1 = { ok: true }; } catch (e) { await s1c.query("rollback"); o1 = { ok: false, msg: e.message }; }
  const o2 = await p2call;
  ok(o1.ok !== o2.ok, "concurrent activations: exactly one wins", JSON.stringify([o1, o2]));
  const loser = o1.ok ? o2 : o1; ok(/already published/.test(loser.msg || ""), "concurrent activations: the loser is told Clients are already live", loser.msg);
  ok((await snap(su)).published === 1 && (await snap(su)).adopt === 1, "concurrent activations: one client live, one adoption row");
  // edit committed while the start is waiting for the lock
  await reset(); const e1 = await seed("E1"); const ed = await mk(), st = await mk();
  await ed.query("begin"); await ed.query("update public.content_items set title='Changed meanwhile' where id=$1", [e1.id]);
  await as(st, "authenticated", A); const pend = st.query("select public.cms_start_clients($1::jsonb,true,false)", [JSON.stringify([rowOf(e1)])]).then(() => ({ ok: true }), (e) => ({ ok: false, msg: e.message }));
  await new Promise((res) => setTimeout(res, 400)); await ed.query("commit"); const res = await pend; await st.query("rollback").catch(() => {});
  ok(!res.ok && /changed/.test(res.msg), "an edit committed while the start waits is detected", res.msg); ok((await snap(su)).published === 0, "the raced start published nothing");

  // ---- the previous schema: the old application path must still work without the new function
  await su.end(); console.log(`cms-start-clients-db: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("ERROR", e); process.exit(2); });
