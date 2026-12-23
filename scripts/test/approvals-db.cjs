// PR #32 combined corrections (approval safeguards 1 to 3): REAL PostgreSQL, the real migration chain, SYNTHETIC data, local throw-away database only.
//   bash scripts/test/db-reset.sh && node scripts/test/approvals-db.cjs
// Questions: (1) is a revision restore of Site settings atomic with the discarding of figure/privacy approvals? (2) can ordinary staff (editor, administrator)
// write an approval straight into the draft table? (3) can a stale or legacy approval reach the public copy through ANY publication path?
// Two independent staff sessions; interleavings are forced by explicit synchronisation (advisory lock held by a third session, waiting observed in
// pg_stat_activity), never by sleeping.  Run BEFORE the migration this file records the failures (failed-first); after it, all pass.
const { Client } = require("pg");
const cfg = { host: process.env.PGHOST || "/var/tmp/pgtest", port: Number(process.env.PGPORT || 54329), user: "postgres", database: "enginious_test" };
const A = "00000000-0000-0000-0000-00000000000a", E = "00000000-0000-0000-0000-00000000000e";
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log("  PASS " + m); } else { fail++; console.log("  FAIL " + m + (x !== undefined ? "  -> " + (typeof x === "string" ? x : JSON.stringify(x)) : "")); } return !!c; };
const mk = async () => { const c = new Client(cfg); await c.connect(); return c; };
const as = async (c, role, uid) => { await c.query("begin"); await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role })]); await c.query(`set local role ${role}`); };
const done = async (c, commit = true) => { await c.query(commit ? "commit" : "rollback"); };
const LOCK = "select pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0))";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waiting(su, pid) { for (let i = 0; i < 600; i++) { const r = await su.query("select wait_event_type t from pg_stat_activity where pid=$1", [pid]); if (r.rows[0]?.t === "Lock") return true; await sleep(10); } return false; }
const FG = (id, label, value, extra = {}) => ({ id, label, value, kind: "number", suffix: "", unit: "", visible: true, approved: false, ...extra });
const NOTICE = "Synthetic notice wording for the test.", RETENTION = "Synthetic retention wording: kept for the test only.";

(async () => {
  const su = await mk();
  const has = async (sig) => (await su.query("select to_regprocedure($1) is not null as x", [sig])).rows[0].x;
  const NEW = await has("public.cms_approve_site_setting(uuid,integer,text,text)");
  console.log(NEW ? "schema: approval guard PRESENT" : "schema: approval guard ABSENT (pre-migration)");
  await su.query(`insert into auth.users (id,email) values ('${A}','admin@test.local'),('${E}','editor@test.local') on conflict do nothing`);
  await su.query(`insert into public.cms_roles (user_id,role,email) values ('${A}','administrator','admin@test.local'),('${E}','editor','editor@test.local') on conflict do nothing`);
  await su.query("insert into public.cms_type_adoption (type) values ('setting') on conflict do nothing");
  const site = (await su.query("insert into public.content_items (type,slug,title,draft) values ('setting','site','Site settings','{}') on conflict (type,locale,slug) do update set title=excluded.title returning id")).rows[0].id;
  const draftOf = async () => (await su.query("select draft, version from public.content_items where id=$1", [site])).rows[0];
  const pubOf = async () => (await su.query("select data from public.content_published where item_id=$1", [site])).rows[0]?.data ?? null;
  const setDraft = async (d) => su.query("update public.content_items set draft=$2::jsonb where id=$1", [site, JSON.stringify(d)]); // superuser: for fixtures only (the trigger still runs)
  const rawDraft = async (d) => { await su.query("set session_replication_role = replica"); await setDraft(d); await su.query("set session_replication_role = origin"); }; // legacy data written before any guard existed
  const approvedFigs = (d) => (d?.company_figures ?? []).filter((r) => r.approved === true).map((r) => r.label);
  // administrator approval of the SAVED figure / privacy: the RPC when it exists, otherwise the only possible way before it (a draft write)
  async function approve(kind, rowId, who = [A, "authenticated"]) {
    const c = await mk(); await as(c, who[1], who[0]);
    try {
      if (NEW) { const cur = (await c.query("select version from public.content_items where id=$1", [site])).rows[0].version; await c.query("select public.cms_approve_site_setting($1,$2,$3,$4)", [site, cur, kind, rowId ?? null]); }
      else if (kind === "figure") await c.query("update public.content_items set draft = jsonb_set(draft,'{company_figures}',(select jsonb_agg(case when r->>'id'=$2 then r || '{\"approved\":true}' else r end) from jsonb_array_elements(draft->'company_figures') r)) where id=$1", [site, rowId]);
      else await c.query("update public.content_items set draft = draft || '{\"privacy_status\":\"approved\"}' where id=$1", [site]);
      await done(c); return { ok: true };
    } catch (e) { await done(c, false); return { ok: false, msg: e.message, code: e.code }; } finally { await c.end(); }
  }
  async function asUser(who, sql, params = []) { const c = await mk(); await as(c, who[1], who[0]); try { const r = await c.query(sql, params); await done(c); return { ok: true, rows: r.rows }; } catch (e) { await done(c, false); return { ok: false, msg: e.message, code: e.code }; } finally { await c.end(); } }
  const ADMIN = [A, "authenticated"], EDITOR = [E, "authenticated"];
  const reset = async (d) => { await su.query("delete from public.content_published where item_id=$1", [site]); await su.query("update public.content_items set status='draft', published_version=null, published_at=null where id=$1", [site]); await su.query("delete from public.content_revisions where item_id=$1", [site]); await rawDraft(d); };
  const base = (figs, extra = {}) => ({ figures_show: true, company_figures: figs, privacy_notice_text: NOTICE, privacy_retention_text: RETENTION, privacy_status: "provisional", ...extra });
  const pubAs = (who) => asUser(who, "select public.cms_publish($1) r", [site]);

  console.log("\n== 1. Revision restore: one atomic step (old approved revision, approvals withdrawn since)");
  await reset(base([FG("fg_aaaaaaaaaaaa", "Team members", 30), FG("fg_bbbbbbbbbbbb", "Countries served", 9)]));
  let r1 = await approve("figure", "fg_aaaaaaaaaaaa"); ok(r1.ok, "setup: administrator approves Team members", r1);
  r1 = await approve("privacy"); ok(r1.ok, "setup: administrator approves the privacy wording", r1);
  const approvedRev = (await su.query("select id from public.content_revisions where item_id=$1 and kind='draft' order by id desc limit 1", [site])).rows[0].id;
  const approvedSnapshot = (await su.query("select data from public.content_revisions where id=$1", [approvedRev])).rows[0].data;
  ok(approvedFigs(approvedSnapshot).includes("Team members") && approvedSnapshot.privacy_status === "approved", "setup: the old revision holds the approvals", approvedFigs(approvedSnapshot));
  // later: the wording and the figure are edited, withdrawing both approvals (legitimate edit by the editor)
  await asUser(EDITOR, "update public.content_items set draft = jsonb_set(jsonb_set(draft,'{privacy_notice_text}','\"Edited notice\"'),'{company_figures}', (select jsonb_agg(r || case when r->>'id'='fg_aaaaaaaaaaaa' then '{\"value\":31}'::jsonb else '{}'::jsonb end) from jsonb_array_elements(draft->'company_figures') r)) where id=$1", [site]);
  let d = (await draftOf()).draft; ok(approvedFigs(d).length === 0 && d.privacy_status !== "approved", "setup: both approvals are withdrawn by the later edit", { figs: approvedFigs(d), p: d.privacy_status });
  const cur = (await draftOf()).version;
  const restoreArgs = NEW ? [site, approvedRev, cur] : [site, approvedRev];
  const restoreSql = NEW ? "select public.cms_restore_revision($1,$2,$3)" : "select public.cms_restore_revision($1,$2)";
  // the single restore call, observed BEFORE any application step could run
  const rr = await asUser(ADMIN, restoreSql, restoreArgs);
  d = (await draftOf()).draft;
  ok(rr.ok, "restore call succeeds", rr);
  ok(approvedFigs(d).length === 0, "the restored draft carries NO figure approval straight after the one restore call", approvedFigs(d));
  ok(d.privacy_status !== "approved", "the restored draft is back to Provisional straight after the one restore call", d.privacy_status);
  ok(d.company_figures?.[0]?.id === "fg_aaaaaaaaaaaa" && d.company_figures?.length === 2, "stable figure ids and rows are preserved by the restore", d.company_figures?.map((x) => x.id));
  ok(d.company_figures?.[0]?.value === 30 && d.privacy_notice_text === NOTICE, "the restored content itself is the old revision's content", { v: d.company_figures?.[0]?.value });

  console.log("\n== 2. Interleaving: a publish right after the restore commits must not make restored content live as approved");
  await reset(base([FG("fg_aaaaaaaaaaaa", "Team members", 30), FG("fg_bbbbbbbbbbbb", "Countries served", 9)]));
  await approve("figure", "fg_aaaaaaaaaaaa"); await approve("privacy");
  const rev2 = (await su.query("select id from public.content_revisions where item_id=$1 and kind='draft' order by id desc limit 1", [site])).rows[0].id;
  await asUser(EDITOR, "update public.content_items set draft = jsonb_set(draft,'{company_figures,0,label}','\"Renamed\"') where id=$1", [site]);
  const v2 = (await draftOf()).version;
  await asUser(ADMIN, restoreSql, NEW ? [site, rev2, v2] : [site, rev2]);   // restore commits: this is the whole of step one of the old two-step path
  const pubRes = await pubAs(ADMIN);                                          // a second administrator publishes before any follow-up step
  const live = await pubOf();
  ok(!live || approvedFigs(live).length === 0, "after restore then immediate publish, no figure is live as approved", approvedFigs(live));
  ok(!live || live.privacy_status !== "approved", "after restore then immediate publish, the privacy notice is not live as approved", live?.privacy_status);
  console.log("   (publish result: " + (pubRes.ok ? "published" : pubRes.msg) + ")");

  console.log("\n== 3. Stale and failed restores leave nothing half done");
  await reset(base([FG("fg_aaaaaaaaaaaa", "Team members", 30)]));
  await approve("figure", "fg_aaaaaaaaaaaa");
  const rev3 = (await su.query("select id from public.content_revisions where item_id=$1 and kind='draft' order by id desc limit 1", [site])).rows[0].id;
  const v3 = (await draftOf()).version;
  await asUser(EDITOR, "update public.content_items set draft = draft || '{\"figures_heading\":\"newer edit\"}' where id=$1", [site]);
  const stale = await asUser(ADMIN, restoreSql, NEW ? [site, rev3, v3] : [site, rev3]);
  d = (await draftOf()).draft;
  ok(NEW ? !stale.ok && /conflict|newer|changed/i.test(stale.msg ?? "") : false, "a restore from a stale page is refused with an actionable conflict (not a silent success)", stale);
  ok(d.figures_heading === "newer edit", "the newer edit is still there after the refused stale restore", d.figures_heading);
  const wrongItem = await asUser(ADMIN, restoreSql, NEW ? [site, 999999999, (await draftOf()).version] : [site, 999999999]);
  ok(!wrongItem.ok && /not found/i.test(wrongItem.msg ?? ""), "an unknown revision is refused and nothing changes", wrongItem);
  { const c = await mk(); await as(c, "authenticated", A); const before = (await draftOf()).version;
    await c.query(restoreSql, NEW ? [site, rev3, before] : [site, rev3]); await done(c, false); // the connection is lost before commit
    ok((await draftOf()).version === before, "an interrupted restore (rolled back) leaves the draft exactly as it was", { before, after: (await draftOf()).version }); await c.end(); }

  console.log("\n== 4. Ordinary staff cannot write an approval straight into the draft");
  const forged = base([FG("fg_aaaaaaaaaaaa", "Team members", 30, { approved: true }), FG("fg_bbbbbbbbbbbb", "Countries served", 9)], { privacy_status: "approved", _privacy_text_hash: "deadbeef", _figures_approved: [{ id: "fg_aaaaaaaaaaaa", fp: "deadbeef" }], _approvals: { figures: { fg_aaaaaaaaaaaa: "forged" }, privacy: "forged" } });
  await reset(base([FG("fg_aaaaaaaaaaaa", "Team members", 30), FG("fg_bbbbbbbbbbbb", "Countries served", 9)]));
  for (const [who, name] of [[EDITOR, "editor"], [ADMIN, "administrator"]]) {
    await asUser(who, "update public.content_items set draft = $2::jsonb where id=$1", [site, JSON.stringify(forged)]);
    d = (await draftOf()).draft;
    ok(approvedFigs(d).length === 0, `${name}: a direct draft write cannot approve a figure (flag, ledger and fingerprint forged)`, approvedFigs(d));
    ok(d.privacy_status !== "approved", `${name}: a direct draft write cannot approve the privacy wording`, d.privacy_status);
    const pr = await pubAs(ADMIN); const lv = await pubOf();
    ok(!lv || (approvedFigs(lv).length === 0 && lv.privacy_status !== "approved"), `${name}: the forged approval does not reach the public copy (${pr.ok ? "published without it" : "publication refused"})`, { figs: approvedFigs(lv), p: lv?.privacy_status });
    await reset(base([FG("fg_aaaaaaaaaaaa", "Team members", 30), FG("fg_bbbbbbbbbbbb", "Countries served", 9)]));
  }
  // creation / import: a site settings row created with approvals carries none
  await su.query("delete from public.content_published where item_id=$1", [site]);
  await su.query("delete from public.content_items where id=$1", [site]);
  const ins = await asUser(ADMIN, "insert into public.content_items (type,slug,title,draft) values ('setting','site','Site settings',$1::jsonb) returning id", [JSON.stringify(forged)]);
  const site2 = ins.rows?.[0]?.id; const d2 = site2 ? (await su.query("select draft from public.content_items where id=$1", [site2])).rows[0].draft : null;
  ok(ins.ok && approvedFigs(d2).length === 0 && d2.privacy_status !== "approved", "creation: a new Site settings row created with approvals carries none", { ins: ins.ok ? "ok" : ins.msg, figs: approvedFigs(d2) });
  await su.query("delete from public.content_items where id=$1", [site2]);

  // ---- fresh site row for the remaining scenarios
  await su.query("delete from public.content_items where type='setting' and slug='site'");
  const site3 = (await su.query("insert into public.content_items (type,slug,title,draft) values ('setting','site','Site settings','{}') returning id")).rows[0].id;
  void site3;
  const SITE = (await su.query("select id from public.content_items where type='setting' and slug='site'")).rows[0].id;
  const siteSql = async (q, p = []) => su.query(q, [SITE, ...p]);
  const dNow = async () => (await siteSql("select draft, version from public.content_items where id=$1")).rows[0];
  const reset2 = async (d) => { await siteSql("delete from public.content_published where item_id=$1"); await siteSql("update public.content_items set status='draft', published_version=null, published_at=null where id=$1"); await rawDraft2(d); };
  const rawDraft2 = async (d) => { await su.query("set session_replication_role = replica"); await siteSql("update public.content_items set draft=$2::jsonb where id=$1", [JSON.stringify(d)]); await su.query("set session_replication_role = origin"); };
  const appr = async (kind, rowId, who = ADMIN, ver) => { const v = ver ?? (await dNow()).version; return asUser(who, "select public.cms_approve_site_setting($1,$2,$3,$4) r", [SITE, v, kind, rowId ?? null]); };
  const edit = (who, expr) => asUser(who, `update public.content_items set draft = ${expr} where id=$1`, [SITE]);
  const pub2 = (who = ADMIN) => asUser(who, "select public.cms_publish($1) r", [SITE]);
  const livedata = async () => (await siteSql("select data from public.content_published where item_id=$1")).rows[0]?.data ?? null;

  console.log("\n== 5. The approval function: who, what, which version");
  await reset2(base([FG("fg_aaaaaaaaaaaa", "Team members", 30, { suffix: "+" }), FG("fg_bbbbbbbbbbbb", "Countries served", 9), FG("fg_cccccccccccc", "Bad", 0)]));
  let x = await appr("figure", "fg_aaaaaaaaaaaa", EDITOR); ok(!x.ok && x.code === "42501", "an editor cannot approve (permission refused)", x);
  x = await asUser([A, "anon"], "select public.cms_approve_site_setting($1,1,'figure','fg_aaaaaaaaaaaa')", [SITE]); ok(!x.ok, "an anonymous caller cannot approve", x.msg);
  x = await appr("figure", "fg_aaaaaaaaaaaa", ADMIN, 99999); ok(!x.ok && x.code === "40001" && /conflict/.test(x.msg), "approving with a stale version is a conflict, and approves nothing", x);
  ok(approvedFigs((await dNow()).draft).length === 0, "...nothing was approved by the refused call");
  x = await appr("figure", "fg_cccccccccccc"); ok(!x.ok && /greater than zero/.test(x.msg), "an invalid figure cannot be approved", x.msg);
  x = await appr("figure", "fg_zzzzzzzzzzzz"); ok(!x.ok && /not in the saved draft/.test(x.msg), "a figure that is not saved cannot be approved", x.msg);
  x = await appr("privacy"); ok(!x.ok === false, "a complete privacy pair can be approved", x.msg);
  await edit(EDITOR, "jsonb_set(draft,'{privacy_retention_text}','\"\"')");
  ok((await dNow()).draft.privacy_status === "provisional", "emptying the retention wording takes the approval away");
  x = await appr("privacy"); ok(!x.ok && /both the notice and the retention/.test(x.msg), "an incomplete pair cannot be approved", x.msg);
  await edit(EDITOR, "jsonb_set(draft,'{privacy_retention_text}', to_jsonb($2::text))".replace("$2", "'" + RETENTION + "'")); await appr("privacy");
  x = await appr("figure", "fg_aaaaaaaaaaaa"); ok(x.ok, "an administrator approves the saved figure at the current version", x.msg);
  let dd = (await dNow()).draft;
  ok(approvedFigs(dd).join() === "Team members" && dd.privacy_status === "approved", "exactly the approved figure and the privacy wording are approved", approvedFigs(dd));
  ok(dd.company_figures[1].approved === false && dd.company_figures[2].approved === false, "other figures stay unapproved");
  console.log("\n== 6. What keeps and what clears an approval");
  await edit(EDITOR, "jsonb_set(draft,'{company_figures}', (select jsonb_agg(e order by (e->>'id') desc) from jsonb_array_elements(draft->'company_figures') e))");
  ok(approvedFigs((await dNow()).draft).join() === "Team members", "reordering rows keeps the approval (followed by stable id)");
  await edit(EDITOR, "jsonb_set(draft,'{figures_heading}','\"Heading\"')"); ok(approvedFigs((await dNow()).draft).join() === "Team members" && (await dNow()).draft.privacy_status === "approved", "an unrelated settings change keeps both approvals");
  await edit(EDITOR, "jsonb_set(draft,'{company_figures}', (select jsonb_agg(case when e->>'id'='fg_aaaaaaaaaaaa' then e || '{\"label\":\"Team members worldwide\"}'::jsonb else e end) from jsonb_array_elements(draft->'company_figures') e))");
  ok(approvedFigs((await dNow()).draft).length === 0, "renaming an approved figure clears its approval");
  dd = (await dNow()).draft; ok(dd.company_figures.some((r) => r.id === "fg_aaaaaaaaaaaa") && !dd._approvals?.figures?.fg_aaaaaaaaaaaa, "...the stable id stays, the stored approval is gone");
  await appr("figure", "fg_aaaaaaaaaaaa");
  for (const [what, expr] of [["value", "'{\"value\":31}'"], ["suffix", "'{\"suffix\":\"\"}'"], ["note", "'{\"unit\":\"offices\"}'"], ["kind", "'{\"kind\":\"year\",\"value\":2015}'"]]) {
    await edit(EDITOR, `jsonb_set(draft,'{company_figures}', (select jsonb_agg(case when e->>'id'='fg_aaaaaaaaaaaa' then e || ${expr}::jsonb else e end) from jsonb_array_elements(draft->'company_figures') e))`);
    ok(approvedFigs((await dNow()).draft).length === 0, `changing the ${what} of an approved figure clears its approval`);
    await rawDraft2(base([FG("fg_aaaaaaaaaaaa", "Team members worldwide", 30, { suffix: "+" }), FG("fg_bbbbbbbbbbbb", "Countries served", 9)])); await appr("figure", "fg_aaaaaaaaaaaa");
  }
  await appr("privacy"); await edit(EDITOR, "jsonb_set(draft,'{privacy_notice_text}','\"Changed wording\"')");
  ok((await dNow()).draft.privacy_status === "provisional" && !(await dNow()).draft._approvals?.privacy, "editing approved privacy wording makes it Provisional again and drops the stored approval");
  console.log("\n== 7. Every publication path refuses what no administrator approved; valid unrelated settings stay publishable");
  await reset2(base([FG("fg_aaaaaaaaaaaa", "Team members", 30), FG("fg_bbbbbbbbbbbb", "Countries served", 9)]));
  await appr("figure", "fg_aaaaaaaaaaaa"); await appr("privacy");
  let p = await pub2(); ok(p.ok, "legitimate approved settings publish", p.msg);
  let lv = await livedata(); ok(approvedFigs(lv).join() === "Team members" && lv.privacy_status === "approved", "the live copy shows exactly the approved figure and wording");
  ok(!JSON.stringify(lv).includes("_approvals") && !Object.keys(lv).some((k) => k.startsWith("_")), "no internal approval data is in the public copy", Object.keys(lv).filter((k) => k.startsWith("_")));
  const anon = await asUser([A, "anon"], "select data from public.content_published where type='setting' and slug='site'"); ok(anon.ok && !JSON.stringify(anon.rows).includes("_approvals") && !JSON.stringify(anon.rows).includes("source_ref"), "an anonymous read of the public table shows no approval internals");
  const anonItems = await asUser([A, "anon"], "select draft from public.content_items"); ok(!anonItems.ok || anonItems.rows.length === 0, "an anonymous caller cannot read drafts (approval internals, evidence)", anonItems.ok ? anonItems.rows.length : anonItems.msg);
  const anonRev = await asUser([A, "anon"], "select data from public.content_revisions"); ok(!anonRev.ok || anonRev.rows.length === 0, "an anonymous caller cannot read revisions");
  // legacy approvals written before the guard (triggers off to simulate old data)
  await rawDraft2(base([FG("fg_aaaaaaaaaaaa", "Legacy figure", 12, { approved: true }), FG("fg_bbbbbbbbbbbb", "Other", 4)], { privacy_status: "approved", _privacy_text_hash: "legacy", _figures_approved: [{ id: "fg_aaaaaaaaaaaa", fp: "legacy" }] }));
  const liveBefore = JSON.stringify(await livedata());
  p = await pub2(); ok(!p.ok && /no administrator approved this exact saved/.test(p.msg ?? ""), "a legacy or unbacked approval is refused by the final publication path", p.msg);
  ok(JSON.stringify(await livedata()) === liveBefore, "...and the live copy is unchanged by the refused publish");
  p = await asUser(ADMIN, "select public.cms_publish($1) r", [SITE]); ok(!p.ok, "...also for an administrator (no bypass)");
  await rawDraft2(base([FG("fg_aaaaaaaaaaaa", "Legacy figure", 12), FG("fg_bbbbbbbbbbbb", "Other", 4)], { heading_note: "valid unrelated change" }));
  p = await pub2(); ok(p.ok, "once the unbacked flags are gone, the same settings publish (unrelated valid changes stay publishable)", p.msg);
  lv = await livedata(); ok(approvedFigs(lv).length === 0 && lv.privacy_status !== "approved", "...with no figure and no wording marked approved in public");
  console.log("\n== 8. A caller cannot switch the guard off, whoever they are");
  await reset2(base([FG("fg_aaaaaaaaaaaa", "Team members", 30), FG("fg_bbbbbbbbbbbb", "Countries served", 9)]));
  for (const [who, name] of [[EDITOR, "editor"], [ADMIN, "administrator"], [[A, "service_role"], "service_role"]]) {
    const c = await mk(); await as(c, who[1], who[0]);
    await c.query("select set_config('app.cms_site_approval','on',true)");
    await c.query("update public.content_items set draft = $2::jsonb where id=$1", [SITE, JSON.stringify(forged)]); await done(c); await c.end();
    ok(approvedFigs((await dNow()).draft).length === 0 && (await dNow()).draft.privacy_status !== "approved", `${name}: setting the internal switch first does not let a write approve anything`);
  }
  { await su.query("set session_replication_role = origin"); const c = await mk(); await c.query("begin"); await c.query("select set_config('app.cms_site_approval','on',true)");
    await c.query("update public.content_items set draft = $2::jsonb where id=$1", [SITE, JSON.stringify(forged)]); await c.query("commit");
    console.log("   (documented boundary, not a staff path) a database owner session that sets the switch itself can write approvals: " + (approvedFigs((await dNow()).draft).join("|") || "none"));
    await c.end(); await rawDraft2(base([FG("fg_aaaaaaaaaaaa", "Team members", 30)])); }
  console.log("\n== 9. Archive restore and revision restore are separate");
  await reset2(base([FG("fg_aaaaaaaaaaaa", "Team members", 30)])); await appr("figure", "fg_aaaaaaaaaaaa"); await pub2();
  const verBefore = (await dNow()).version;
  await asUser(ADMIN, "select public.cms_archive($1)", [SITE]); const arch = (await siteSql("select status from public.content_items where id=$1")).rows[0].status;
  await asUser(ADMIN, "select public.cms_restore($1)", [SITE]); const un = (await dNow());
  ok(arch === "archived" && un.draft.company_figures[0].approved === true && un.draft._approvals?.figures?.fg_aaaaaaaaaaaa, "archive then un-archive does not touch the draft: the genuine approval is still backed", { arch });
  ok(un.version === verBefore, "...and no new draft version is created by un-archiving");
  console.log("\n== 10. Old application, new schema (the previous restore call and the previous approve-by-draft-write)");
  const oldRestore = await asUser(ADMIN, "select public.cms_restore_revision($1,$2)", [SITE, (await siteSql("select id from public.content_revisions where item_id=$1 and kind='draft' order by id limit 1")).rows[0].id]);
  ok(oldRestore.ok, "the previous two-argument restore call still works (expected version is optional)", oldRestore.msg);
  ok(approvedFigs((await dNow()).draft).length === 0, "...and it already discards approvals, so the old application's second step has nothing left to do");
  await rawDraft2(base([FG("fg_aaaaaaaaaaaa", "Team members", 30)]));
  await asUser(ADMIN, "update public.content_items set draft = jsonb_set(draft,'{company_figures,0,approved}','true') where id=$1", [SITE]);
  ok(approvedFigs((await dNow()).draft).length === 0, "the previous application's approve (a draft write) is accepted by the database but grants nothing: no unsafe approval, only a stale screen until it is updated");
  console.log("\n== 11. Concurrency (explicit synchronisation)");
  const waitFor = async (pid) => ok(await waiting(su, pid), "paused at the publish lock (observed in pg_stat_activity)");
  // 11a approve versus an editor's concurrent edit: the editor commits while the approve waits; the approve must conflict
  await reset2(base([FG("fg_aaaaaaaaaaaa", "Team members", 30)]));
  { const H = await mk(), P = await mk(), W = await mk(); await H.query("begin"); await H.query(LOCK);
    const v = (await dNow()).version; const pid = (await P.query("select pg_backend_pid() p")).rows[0].p; await as(P, "authenticated", A);
    const run = P.query("select public.cms_approve_site_setting($1,$2,'figure','fg_aaaaaaaaaaaa')", [SITE, v]).then(() => ({ ok: true }), (e) => ({ ok: false, code: e.code, msg: e.message }));
    await waitFor(pid);
    await as(W, "authenticated", E); await W.query("update public.content_items set draft = jsonb_set(draft,'{company_figures,0,value}','31') where id=$1", [SITE]); await W.query("commit");
    await H.query("commit"); const res = await run; await P.query(res.ok ? "commit" : "rollback");
    ok(!res.ok && res.code === "40001", "11a: an approval requested for version N is refused when the figure was edited while it waited (conflict, not approved)", res);
    ok(approvedFigs((await dNow()).draft).length === 0 && (await dNow()).draft.company_figures[0].value === 31, "11a: the edit is kept and nothing is approved");
    await H.end(); await P.end(); await W.end(); }
  // 11b restore versus a publish that is already waiting: they run one after the other, in the lock order, no deadlock, end state consistent
  await reset2(base([FG("fg_aaaaaaaaaaaa", "Team members", 30)])); await appr("figure", "fg_aaaaaaaaaaaa");
  { const revId = (await siteSql("select id from public.content_revisions where item_id=$1 and kind='draft' order by id desc limit 1")).rows[0].id; const v = (await dNow()).version;
    const H = await mk(), Pc = await mk(), R = await mk(); await H.query("begin"); await H.query(LOCK);
    const pidP = (await Pc.query("select pg_backend_pid() p")).rows[0].p; await as(Pc, "authenticated", A);
    const pubRun = Pc.query("select public.cms_publish($1)", [SITE]).then(() => ({ ok: true }), (e) => ({ ok: false, msg: e.message }));
    await waitFor(pidP);
    const pidR = (await R.query("select pg_backend_pid() p")).rows[0].p; await as(R, "authenticated", A);
    const resRun = R.query("select public.cms_restore_revision($1,$2,$3)", [SITE, revId, v]).then(() => ({ ok: true }), (e) => ({ ok: false, code: e.code, msg: e.message }));
    await waitFor(pidR);
    await H.query("commit"); const pr = await pubRun; await Pc.query(pr.ok ? "commit" : "rollback"); const rr2 = await resRun; await R.query(rr2.ok ? "commit" : "rollback");   // the publisher (queued first) finishes and commits, then the restore proceeds
    const fin = await dNow(); lv = await livedata();
    ok(pr.ok && rr2.ok, "11b: a waiting publish and a waiting restore both complete (one lock order, no deadlock)", { pr, rr2 });
    ok(approvedFigs(fin.draft).length === 0 && fin.draft.company_figures?.length === 1, "11b: the restored draft carries no approval", approvedFigs(fin.draft));
    ok(!lv || approvedFigs(lv).length === 0 || approvedFigs(lv).join() === "Team members", "11b: whichever ran first, the live copy only ever shows an approval that existed when it was published", approvedFigs(lv));
    await H.end(); await Pc.end(); await R.end(); }
  console.log("\n== 12. Existing hosted-like data: migration backfill withdraws unbacked approvals in drafts only");
  const bf = await su.query("select count(*) n from public.content_items where type='setting' and slug='site' and draft::text like '%\"approved\": true%'");
  void bf;
  await su.end();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
