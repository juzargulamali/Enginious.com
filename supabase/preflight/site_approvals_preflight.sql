-- PR #32 site approvals: PREFLIGHT and POSTFLIGHT. READ ONLY: one read-only transaction of SELECTs. It changes nothing.
-- Run it BEFORE 20261223000000_site_approvals.sql and keep the output; run it again AFTER and compare. After: section 1 turns true; section 3 shows the approvals withdrawn (the figure and privacy counts fall to 0); sections 2, 4 and 6 are unchanged except 6 now reports the grants; in section 5 `records` and `live_versions` are identical and `sum_of_versions` and `revisions` each rise by exactly the number of Site settings RECORDS that held an approval (section 3, records_to_change), one new draft version and one revision per record, not per approved figure.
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
  (select count(*) from public.content_items where type = 'setting' and slug = 'site' and draft ? '_approvals') as drafts_with_database_approvals,
  -- RECORDS that will get one new draft version each (a record with three approved figures and an approved notice still gets one): this is the number section 5 rises by
  (select count(*) from public.content_items i where i.type = 'setting' and i.slug = 'site'
     and (i.draft ->> 'privacy_status' = 'approved'
          or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(i.draft -> 'company_figures') = 'array' then i.draft -> 'company_figures' else '[]'::jsonb end) f where f -> 'approved' = 'true'::jsonb))) as records_to_change;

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
