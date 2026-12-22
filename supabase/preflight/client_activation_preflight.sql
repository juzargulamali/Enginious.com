-- Enhancement 04 preflight and verification. READ ONLY: one read-only transaction of SELECTs. It changes nothing.
-- Run it BEFORE 20261221000000_client_activation.sql and keep the output; run it again AFTER and compare (section 1 changes, the rest must not).
-- It prints counts and function names only: no client name, permission value, email or enquiry content.
begin transaction read only;

select '1. new functions installed' as section,
  to_regprocedure('public.cms_start_clients(jsonb,boolean,boolean)') is not null as cms_start_clients,        -- false before, true after
  to_regprocedure('public.cms_client_publish_problems(jsonb)') is not null as cms_client_publish_problems;    -- false before, true after

select '2. prerequisites (all must be true)' as section,
  to_regprocedure('public.cms_publish_guard(uuid)') is not null as publish_guard,
  to_regprocedure('public.cms_publish_core(uuid)') is not null as publish_core,
  to_regclass('public.cms_type_adoption') is not null as adoption_table;

select '3. Clients section state (the migration changes none of this)' as section,
  exists (select 1 from public.cms_type_adoption where type = 'client') as clients_already_on_cms,
  (select count(*) from public.content_items where type = 'client' and status = 'draft') as client_drafts,
  (select count(*) from public.content_items where type = 'client' and status = 'draft' and imported_at is not null) as imported_drafts,
  (select count(*) from public.content_published where type = 'client') as live_clients;

select '4. other sections adopted (unchanged by the migration)' as section, type from public.cms_type_adoption order by type;

select '5. totals (must be identical after the migration)' as section,
  (select count(*) from public.content_items) as records, (select count(*) from public.content_published) as live_versions,
  (select coalesce(sum(version), 0) from public.content_items) as sum_of_versions, (select count(*) from public.content_revisions) as revisions;

select '6. client drafts that the new database rule would refuse to publish (name permission missing)' as section,
  count(*) filter (where (draft -> '_display_approved') is distinct from 'true'::jsonb) as without_name_permission,
  count(*) as client_drafts
from public.content_items where type = 'client' and status = 'draft';

rollback;
