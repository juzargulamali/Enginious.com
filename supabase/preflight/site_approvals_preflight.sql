-- PR #32 site approvals: PREFLIGHT and POSTFLIGHT. READ ONLY: one read-only transaction of SELECTs. It changes nothing.
-- Run it BEFORE 20261223000000_site_approvals.sql and keep the output; run it again AFTER and compare (sections 1 and 3 change, 4 and 5 must not).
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

select '3. Site settings draft approvals (the migration withdraws every one that was not granted through cms_approve_site_setting)' as section,
  (select count(*) from public.content_items where type = 'setting' and slug = 'site') as site_rows,
  (select count(*) from public.content_items i, jsonb_array_elements(case when jsonb_typeof(i.draft -> 'company_figures') = 'array' then i.draft -> 'company_figures' else '[]'::jsonb end) f
     where i.type = 'setting' and i.slug = 'site' and f -> 'approved' = 'true'::jsonb) as draft_figures_marked_approved,
  (select count(*) from public.content_items where type = 'setting' and slug = 'site' and draft ->> 'privacy_status' = 'approved') as draft_privacy_marked_approved,
  (select count(*) from public.content_items where type = 'setting' and slug = 'site' and draft ? '_approvals') as drafts_with_database_approvals;

select '4. live (published) Site settings: the migration never changes these' as section,
  (select count(*) from public.content_published where type = 'setting' and slug = 'site') as live_site_rows,
  (select count(*) from public.content_published p, jsonb_array_elements(case when jsonb_typeof(p.data -> 'company_figures') = 'array' then p.data -> 'company_figures' else '[]'::jsonb end) f
     where p.type = 'setting' and p.slug = 'site' and f -> 'approved' = 'true'::jsonb) as live_figures_marked_approved,
  (select count(*) from public.content_published where type = 'setting' and slug = 'site' and data ->> 'privacy_status' = 'approved') as live_privacy_marked_approved,
  (select coalesce(sum(version), 0) from public.content_published) as sum_of_live_versions;

select '5. totals (records and live versions identical after; draft versions and revisions rise only by the rows counted in section 3)' as section,
  (select count(*) from public.content_items) as records, (select count(*) from public.content_published) as live_versions,
  (select coalesce(sum(version), 0) from public.content_items) as sum_of_versions, (select count(*) from public.content_revisions) as revisions;

select '6. grants (after: authenticated true, anon false)' as section,
  has_function_privilege('authenticated', 'public.cms_approve_site_setting(uuid,integer,text,text)', 'execute') is true as authenticated_may_call_approve,
  has_function_privilege('anon', 'public.cms_approve_site_setting(uuid,integer,text,text)', 'execute') is true as anon_may_call_approve
where to_regprocedure('public.cms_approve_site_setting(uuid,integer,text,text)') is not null;

select '7. POSTFLIGHT: approved flags in Site settings drafts with no administrator approval recorded (must be 0 after)' as section,
  (select count(*) from public.content_items i, jsonb_array_elements(case when jsonb_typeof(i.draft -> 'company_figures') = 'array' then i.draft -> 'company_figures' else '[]'::jsonb end) f
     where i.type = 'setting' and i.slug = 'site' and f -> 'approved' = 'true'::jsonb and not coalesce((i.draft #> '{_approvals,figures}') ? (f ->> 'id'), false))
  + (select count(*) from public.content_items i where i.type = 'setting' and i.slug = 'site' and i.draft ->> 'privacy_status' = 'approved' and not (i.draft #> '{_approvals}') ? 'privacy') as unbacked;

rollback;
