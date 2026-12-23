-- PR #32 site approvals: PREFLIGHT and POSTFLIGHT. READ ONLY: one read-only transaction of SELECTs. It changes nothing.
-- Run it BEFORE 20261223000000_site_approvals.sql and keep the output; run it again AFTER and compare.
-- BEFORE, section 3 is a FORECAST. records_to_change is exactly the number of Site settings records the backfill will update, because it writes out the backfill's own rule:
-- a record changes when it holds an approved flag, OR a legacy key (_approvals, _figures_approved, _privacy_text_hash), OR a figure whose "approved" is not exactly false
-- (missing, null or non-boolean is rewritten to false, so an older record with no approved flag at all still changes once). records_with_approval_flag is the subset with a true
-- approval; the rest are normalization only. Each changed record gets ONE new draft version and ONE revision, whatever it held. The true approval totals (figures, privacy)
-- are the separate columns before it, never inferred from records_to_change. In section 5, `records` and `live_versions` stay identical and `sum_of_versions` and `revisions`
-- each rise by exactly records_to_change; live values and hidden/visible state are untouched.
-- AFTER, section 3 is NOT a forecast any more: the backfill does not run again, the figure and privacy approval totals fall to 0 (until administrators approve again), and any
-- record holding an approval granted through the new function shows in drafts_with_database_approvals and records_with_approval_flag (and so records_to_change, which then only
-- reports what a re-run of the backfill WOULD change). After the migration, compare section 5 against the BEFORE section 5 plus the BEFORE records_to_change, and require section 7 to be 0.
-- It prints counts and function names only: no figure label, value, privacy wording, email or enquiry content.
begin transaction read only;

select '1. new objects installed (all false before, all true after)' as section,
  to_regprocedure('public.cms_approve_site_setting(uuid,integer,text,text)') is not null as approve_function,
  to_regprocedure('public.cms_site_approvals_ready()') is not null as readiness_probe,
  to_regprocedure('public.cms_restore_revision(uuid,bigint,integer)') is not null as atomic_restore,
  to_regprocedure('public.cms_publish_guard_base(uuid)') is not null as publish_guard_base,
  to_regprocedure('public.cms_site_approvals_apply(jsonb,jsonb)') is not null as approval_rule,
  exists (select 1 from pg_trigger where tgname = 'content_items_a_site_approvals' and not tgisinternal and tgenabled <> 'D') as write_guard_enabled;

select '2. prerequisites (all must be true)' as section,
  to_regprocedure('public.cms_publish_guard(uuid)') is not null as publish_guard,
  to_regprocedure('public.cms_publish_core(uuid)') is not null as publish_core,
  to_regprocedure('public.cms_restore_revision(uuid,bigint)') is not null or to_regprocedure('public.cms_restore_revision(uuid,bigint,integer)') is not null as restore_revision,
  to_regclass('public.content_items') is not null as content_items;

select '3. Site settings drafts: approval totals (true flags) and FORECAST of records the backfill will update (before the migration)' as section,
  (select count(*) from public.content_items where type = 'setting' and slug = 'site') as site_rows,
  (select count(*) from public.content_items i, jsonb_array_elements(case when jsonb_typeof(i.draft -> 'company_figures') = 'array' then i.draft -> 'company_figures' else '[]'::jsonb end) f
     where i.type = 'setting' and i.slug = 'site' and f -> 'approved' = 'true'::jsonb) as draft_figures_marked_approved,
  (select count(*) from public.content_items where type = 'setting' and slug = 'site' and draft ->> 'privacy_status' = 'approved') as draft_privacy_marked_approved,
  (select count(*) from public.content_items where type = 'setting' and slug = 'site' and draft ? '_approvals') as drafts_with_database_approvals,
  -- Approval totals above are TRUE flags. The next two columns count RECORDS (each once, and normalization_only = records_to_change - records_with_approval_flag):
  -- records_with_approval_flag: records holding at least one approved figure or an approved privacy notice.
  (select count(*) from public.content_items i where i.type = 'setting' and i.slug = 'site'
     and (i.draft ->> 'privacy_status' = 'approved'
          or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(i.draft -> 'company_figures') = 'array' then i.draft -> 'company_figures' else '[]'::jsonb end) f where f -> 'approved' = 'true'::jsonb))) as records_with_approval_flag,
  -- records_to_change: records the backfill will actually update, i.e. where cms_site_approvals_apply('{}', draft) differs from the draft. It is the real rule, written out
  -- here without calling the (not yet installed) function: the record holds a legacy key (_approvals, _figures_approved, _privacy_text_hash), OR an approved privacy notice,
  -- OR any figure object whose "approved" is not exactly false (a missing, null, true or non-boolean value is rewritten to false). Each such record gets ONE new draft version and ONE revision.
  (select count(*) from public.content_items i where i.type = 'setting' and i.slug = 'site'
     and (i.draft ?| array['_approvals', '_figures_approved', '_privacy_text_hash']
          or i.draft ->> 'privacy_status' = 'approved'
          or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(i.draft -> 'company_figures') = 'array' then i.draft -> 'company_figures' else '[]'::jsonb end) f
                      where jsonb_typeof(f) = 'object' and f -> 'approved' is distinct from 'false'::jsonb))) as records_to_change;

select '4. live (published) Site settings: the migration never changes these' as section,
  (select count(*) from public.content_published where type = 'setting' and slug = 'site') as live_site_rows,
  (select count(*) from public.content_published p, jsonb_array_elements(case when jsonb_typeof(p.data -> 'company_figures') = 'array' then p.data -> 'company_figures' else '[]'::jsonb end) f
     where p.type = 'setting' and p.slug = 'site' and f -> 'approved' = 'true'::jsonb) as live_figures_marked_approved,
  (select count(*) from public.content_published where type = 'setting' and slug = 'site' and data ->> 'privacy_status' = 'approved') as live_privacy_marked_approved,
  (select coalesce(sum(version), 0) from public.content_published) as sum_of_live_versions;

select '5. totals (records and live versions identical after; the sum of draft versions and the revision count each rise by records_to_change from section 3, one per changed record)' as section,
  (select count(*) from public.content_items) as records, (select count(*) from public.content_published) as live_versions,
  (select coalesce(sum(version), 0) from public.content_items) as sum_of_versions, (select count(*) from public.content_revisions) as revisions;

select '6. grants (after: authenticated true, anon false)' as section,
  has_function_privilege('authenticated', 'public.cms_approve_site_setting(uuid,integer,text,text)', 'execute') is true as authenticated_may_call_approve,
  has_function_privilege('anon', 'public.cms_approve_site_setting(uuid,integer,text,text)', 'execute') is true as anon_may_call_approve
where to_regprocedure('public.cms_approve_site_setting(uuid,integer,text,text)') is not null;

select '7. POSTFLIGHT: approved flags in Site settings drafts with no administrator approval recorded (must be 0 after)' as section,
  -- a missing, empty or malformed ledger counts as "no approval recorded": every test below is null-safe, so evidence that is absent is counted, never dropped
  (select count(*) from public.content_items i, jsonb_array_elements(case when jsonb_typeof(i.draft -> 'company_figures') = 'array' then i.draft -> 'company_figures' else '[]'::jsonb end) f
     where i.type = 'setting' and i.slug = 'site' and f -> 'approved' = 'true'::jsonb
       and not coalesce(jsonb_typeof(i.draft #> '{_approvals,figures}') = 'object' and (i.draft #> '{_approvals,figures}') ? coalesce(f ->> 'id', ''), false)) as unbacked_figures,
  (select count(*) from public.content_items i where i.type = 'setting' and i.slug = 'site' and i.draft ->> 'privacy_status' = 'approved'
       and not coalesce(jsonb_typeof(i.draft -> '_approvals') = 'object' and (i.draft -> '_approvals') ? 'privacy', false)) as unbacked_privacy,
  (select count(*) from public.content_items i, jsonb_array_elements(case when jsonb_typeof(i.draft -> 'company_figures') = 'array' then i.draft -> 'company_figures' else '[]'::jsonb end) f
     where i.type = 'setting' and i.slug = 'site' and f -> 'approved' = 'true'::jsonb
       and not coalesce(jsonb_typeof(i.draft #> '{_approvals,figures}') = 'object' and (i.draft #> '{_approvals,figures}') ? coalesce(f ->> 'id', ''), false))
  + (select count(*) from public.content_items i where i.type = 'setting' and i.slug = 'site' and i.draft ->> 'privacy_status' = 'approved'
       and not coalesce(jsonb_typeof(i.draft -> '_approvals') = 'object' and (i.draft -> '_approvals') ? 'privacy', false)) as unbacked;

rollback;
