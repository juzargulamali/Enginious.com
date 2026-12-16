-- Phase 3: the list of link fields, brought in step with the content model.
--
-- WHY: Phase 3 adds six link fields to existing content types (related projects, related technologies, the pages a question
-- appears on, a region's highlighted technologies and local team) and rewords three labels. The database keeps its own copy of
-- this list (cms_ref_fields, from 20261217000000) for two things only: writing stable identities next to slug-only links, and
-- the publish guard's "this new link matches no record" check. Nothing else is changed: no table, column, policy, trigger or
-- content row is touched, and no existing link is re-judged.
--
-- WITHOUT this migration the website and CMS work in full: the application binds and checks the new links itself (as it did for
-- every link before Phase 2's migration). The database-level backstop simply does not cover the six new fields, and messages
-- raised by the database for three reworded fields use their earlier labels.
--
-- Safe to run more than once. PREFLIGHT (read only): supabase/preflight/phase3_preflight.sql.
-- VERIFY afterwards:  select count(*) from public.cms_ref_fields();   -- expect 19
-- ROLLBACK: run the "create or replace function public.cms_ref_fields()" statement from
--   supabase/migrations/20261217000000_relationships_publish_guards.sql again (the 13-row list). Identities already written for
--   the new fields are harmless and stay.

do $prereq$
begin
  if to_regprocedure('public.cms_ref_fields()') is null then
    raise exception 'ABORTED: apply 20261217000000_relationships_publish_guards.sql first. Nothing was changed.' using errcode = 'P0001';
  end if;
end
$prereq$;

-- BEGIN cms_ref_fields (checked against the content model by src/lib/cms/refs-sql.test.ts)
create or replace function public.cms_ref_fields()
returns table (type text, key text, target text, label text) language sql immutable set search_path = '' as $$
  values
    ('project', 'technologies', 'technology', 'Technologies used'),
    ('project', 'related', 'project', 'Related projects (optional)'),
    ('technology', 'projects', 'project', 'Related projects (optional extra)'),
    ('technology', 'related', 'technology', 'Related technologies (optional)'),
    ('solution', 'technologies', 'technology', 'Relevant technologies'),
    ('solution', 'projects', 'project', 'Relevant projects'),
    ('region', 'services_local', 'solution', 'Services delivered locally from this office'),
    ('region', 'services_dubai', 'solution', 'Services supported by the Dubai team'),
    ('region', 'projects', 'project', 'Featured projects'),
    ('region', 'technologies', 'technology', 'Relevant technologies'),
    ('region', 'team', 'person', 'Local team members'),
    ('client', 'projects', 'project', 'Related projects'),
    ('testimonial', 'client', 'client', 'Client record'),
    ('testimonial', 'project', 'project', 'Related project'),
    ('article', 'author', 'person', 'Author'),
    ('article', 'technologies', 'technology', 'Related technologies'),
    ('article', 'projects', 'project', 'Related projects'),
    ('faq', 'solutions', 'solution', 'Show on these solutions'),
    ('faq', 'technologies', 'technology', 'Show on these technologies')
$$;
-- END cms_ref_fields

notify pgrst, 'reload schema';
