-- Phase 3 preflight. READ ONLY: one read-only transaction of SELECTs. It changes nothing.
-- Run it before 20261218000000_phase3_link_fields.sql and keep the output.
begin transaction read only;

select '1. link fields the database knows now' as section, count(*) as fields from public.cms_ref_fields();   -- 13 before, 19 after

-- The new fields hold nothing until editors use them, so the migration has nothing to rewrite. This shows what exists already.
with fields(type, key) as (values ('project','related'), ('technology','related'), ('faq','solutions'), ('faq','technologies'), ('region','technologies'), ('region','team'))
select '2. records already using a Phase 3 link field' as section, f.type, f.key,
  (select count(*) from public.content_items i where i.type = f.type and i.status <> 'archived' and jsonb_typeof(i.draft -> f.key) = 'array' and jsonb_array_length(i.draft -> f.key) > 0) as working_copies,
  (select count(*) from public.content_published c where c.type = f.type and jsonb_typeof(c.data -> f.key) = 'array' and jsonb_array_length(c.data -> f.key) > 0) as live_versions
from fields f order by 2, 3;

select '3. totals (must be identical after the migration)' as section,
  (select count(*) from public.content_items) as records, (select count(*) from public.content_published) as live_versions,
  (select coalesce(sum(version), 0) from public.content_items) as sum_of_versions, (select count(*) from public.content_revisions) as revisions;

rollback;
