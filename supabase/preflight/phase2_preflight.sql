-- Eligibility matches the migration: archived working copies are outside the backfill and are not counted here.
-- Phase 2 preflight. READ ONLY: every statement is a SELECT, wrapped in a read-only transaction. It changes nothing and can be
-- run in the Supabase SQL editor before the two Phase 2 migrations to see what they will do. Keep the output with the backup.
begin transaction read only;

with fields(type, key, target) as (values
  ('project','technologies','technology'), ('technology','projects','project'), ('solution','technologies','technology'),
  ('solution','projects','project'), ('region','services_local','solution'), ('region','services_dubai','solution'),
  ('region','projects','project'), ('client','projects','project'), ('testimonial','client','client'),
  ('testimonial','project','project'), ('article','author','person'), ('article','technologies','technology'), ('article','projects','project')),
prefix(type, p) as (values ('project','/work/'), ('technology','/technologies/'), ('article','/insights/'), ('role','/careers/')),
copies as (
  select 'working copy' as copy, i.id, i.type, i.slug, i.draft as data from public.content_items i where i.status <> 'archived'
  union all select 'live version', c.item_id, c.type, c.slug, c.data from public.content_published c),
links as (
  select c.copy, c.type, c.slug, f.key, f.target, s.v as stored, (c.data #>> array['ref_ids', f.key, s.v]) is not null as bound
  from copies c join fields f on f.type = c.type
  cross join lateral (select v from jsonb_array_elements_text(case jsonb_typeof(c.data -> f.key) when 'array' then c.data -> f.key when 'string' then jsonb_build_array(c.data ->> f.key) else '[]'::jsonb end) v where v <> '') s),
history as (
  select item_id, slug from public.content_revisions union select id, slug from public.content_items union select item_id, slug from public.content_published),
judged as (
  select l.*, h.id as holder,
    exists (select 1 from history x join public.content_items xi on xi.id = x.item_id where xi.type = l.target and x.slug = l.stored and x.item_id <> h.id) as other_owner,
    exists (select 1 from public.cms_audit a where a.action = 'content.delete' and a.target = l.target || '/' || l.stored) as deleted_owner,
    exists (select 1 from prefix p join public.redirects r on r.source_path = p.p || l.stored and r.enabled where p.type = l.target) as redirected
  from links l left join public.content_items h on h.type = l.target and h.slug = l.stored and h.locale = 'en')
select '1. links: what the identity backfill will do' as section, copy,
  case when bound then 'already tied to a record: untouched'
       when holder is null then 'no record holds this slug: left as text (Content health proposes a repair)'
       when other_owner or deleted_owner or redirected then 'slug was reused or redirected: left as text, a person decides'
       else 'will be tied to the one record that has always held this slug (text, order and version unchanged)' end as outcome,
  count(*) as links, count(distinct type || '/' || slug) as records
from judged group by 2, 3 order by 2, 3;

select '2. published technologies by category (live version)' as section, coalesce(nullif(c.data ->> 'category', ''), '(none)') as category, count(*) as technologies
from public.content_published c where c.type = 'technology' group by 2 order by 2;

select '3. published category list (Site settings, live)' as section, coalesce((select string_agg(coalesce(nullif(r ->> 'key', ''), r ->> 'label'), ', ') from jsonb_array_elements(c.data -> 'technology_categories') r), '(built-in list)') as categories
from (select 1) one left join public.content_published c on c.type = 'setting' and c.slug = 'site';

select '4. deletions that become slug history' as section, count(*) as recorded_deletions from public.cms_audit where action = 'content.delete';

select '5. storage limits now (bytes)' as section, id as bucket, file_size_limit from storage.buckets where id in ('media', 'private', 'documents') order by id;

select '6. totals (compare after the migration: they must be identical)' as section,
  (select count(*) from public.content_items) as records, (select count(*) from public.content_published) as live_versions,
  (select coalesce(sum(version), 0) from public.content_items) as sum_of_versions, (select count(*) from public.content_revisions) as revisions,
  (select count(*) from public.content_items where status = 'published' and version > published_version) as records_with_unpublished_edits;

rollback;
