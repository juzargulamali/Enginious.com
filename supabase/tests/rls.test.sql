-- LOCAL database security tests (run with scripts/test/rls.sh against the throw-away test database).
-- Each check runs a statement as a given Postgres role + JWT subject and compares the outcome.
\set ON_ERROR_STOP off
create schema if not exists t;
create table if not exists t.results (n serial, name text, ok boolean, got text);
truncate t.results;

create or replace function t.run(p_role text, p_uid uuid, p_sql text) returns text language plpgsql as $$
declare n bigint; res text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    get diagnostics n = row_count;
    res := 'ok:' || n;
  exception when others then
    res := 'err:' || sqlstate;
  end;
  reset role;
  return res;
end $$;

create or replace function t.expect(p_name text, p_role text, p_uid uuid, p_sql text, p_want text) returns void language plpgsql as $$
declare got text;
begin
  got := t.run(p_role, p_uid, p_sql);
  insert into t.results (name, ok, got) values (p_name || '  [want ' || p_want || ']', got like p_want, got);
end $$;

-- returns the scalar text result of a query run as a role (for value assertions)
create or replace function t.val(p_role text, p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
  execute format('set local role %I', p_role);
  begin execute p_sql into v; exception when others then v := 'err:' || sqlstate; end;
  reset role;
  return v;
end $$;
create or replace function t.eq(p_name text, p_role text, p_uid uuid, p_sql text, p_want text) returns void language plpgsql as $$
declare got text;
begin
  got := t.val(p_role, p_uid, p_sql);
  insert into t.results (name, ok, got) values (p_name || '  [want ' || p_want || ']', got is not distinct from p_want, got);
end $$;

-- users: administrator A, editor E, signed-up outsider O with no role
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'editor@test.local'),
  ('00000000-0000-0000-0000-0000000000f0', 'outsider@test.local'),
  ('00000000-0000-0000-0000-0000000000b0', 'admin2@test.local') on conflict do nothing;
insert into public.cms_roles (user_id, role, email) values
  ('00000000-0000-0000-0000-00000000000a', 'administrator', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'editor', 'editor@test.local') on conflict do nothing;

\set A '00000000-0000-0000-0000-00000000000a'
\set E '00000000-0000-0000-0000-00000000000e'
\set O '00000000-0000-0000-0000-0000000000f0'
\set B '00000000-0000-0000-0000-0000000000b0'

-- ============ roles and escalation
select t.expect('anon cannot read cms_roles', 'anon', null, 'select * from public.cms_roles', 'err:42501');
select t.eq('outsider (signed up, no role) sees no roles', 'authenticated', :'O', 'select count(*) from public.cms_roles', '0');
select t.expect('outsider cannot insert a role for self', 'authenticated', :'O', format($q$insert into public.cms_roles (user_id, role) values (%L, 'administrator')$q$, :'O'), 'err:42501');
select t.expect('editor cannot insert a role', 'authenticated', :'E', format($q$insert into public.cms_roles (user_id, role) values (%L, 'administrator')$q$, :'O'), 'err:42501');
select t.expect('editor cannot promote self (update affects 0 rows)', 'authenticated', :'E', format($q$update public.cms_roles set role = 'administrator' where user_id = %L$q$, :'E'), 'ok:0');
select t.eq('editor is still an editor', 'authenticated', :'E', 'select public.cms_role()', 'editor');
select t.eq('editor sees only own role row', 'authenticated', :'E', 'select count(*) from public.cms_roles', '1');
select t.eq('administrator sees all role rows', 'authenticated', :'A', 'select count(*) from public.cms_roles', '2');
select t.expect('editor cannot delete roles', 'authenticated', :'E', 'delete from public.cms_roles', 'ok:0');
select t.expect('last administrator cannot be demoted', 'authenticated', :'A', format($q$update public.cms_roles set role = 'editor' where user_id = %L$q$, :'A'), 'err:P0001');
select t.expect('administrator can disable an editor', 'authenticated', :'A', format($q$update public.cms_roles set disabled = true where user_id = %L$q$, :'E'), 'ok:1');
select t.eq('disabled editor has no role', 'authenticated', :'E', 'select coalesce(public.cms_role(), ''none'')', 'none');
select t.expect('administrator re-enables editor', 'authenticated', :'A', format($q$update public.cms_roles set disabled = false where user_id = %L$q$, :'E'), 'ok:1');
select t.expect('editor cannot read audit log', 'authenticated', :'E', 'select * from public.cms_audit', 'ok:0');
select t.expect('nobody can insert audit rows directly', 'authenticated', :'A', $q$insert into public.cms_audit (action) values ('x')$q$, 'err:42501');

-- ============ content: drafts are private
select t.expect('anon cannot read content_items (drafts)', 'anon', null, 'select * from public.content_items', 'err:42501');
select t.expect('outsider cannot create content', 'authenticated', :'O', $q$insert into public.content_items (type, slug, title) values ('project', 'x', 'X')$q$, 'err:42501');
select t.expect('outsider reads no drafts', 'authenticated', :'O', 'select * from public.content_items', 'ok:0');
select t.expect('outsider cannot publish', 'authenticated', :'O', $q$select public.cms_publish(gen_random_uuid())$q$, 'err:42501');
select t.expect('anon cannot call publish', 'anon', null, $q$select public.cms_publish(gen_random_uuid())$q$, 'err:42501');
select t.expect('editor can create a draft', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('project', 'alpha', 'Alpha', '{"summary":"Original summary","_note":"internal only"}')$q$, 'ok:1');
select t.expect('slug collision is rejected', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title) values ('project', 'alpha', 'Alpha again')$q$, 'err:23505');
select t.expect('same slug allowed for another type', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('technology', 'alpha', 'Alpha tech', '{}')$q$, 'ok:1');
select t.expect('client cannot insert a published item directly', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, status) values ('project', 'sneaky', 'S', 'published')$q$, 'ok:1');
select t.eq('...but the status is forced to draft', 'authenticated', :'E', $q$select status from public.content_items where slug = 'sneaky'$q$, 'draft');
select t.expect('client cannot flip status by update', 'authenticated', :'E', $q$update public.content_items set status = 'published' where slug = 'sneaky'$q$, 'err:42501');
select t.expect('public sees nothing before publishing', 'anon', null, 'select * from public.content_published', 'ok:0');

-- ============ starter imports: draft-only, explicit reviewed publish
select t.expect('editor imports a starter draft (imported_at set)', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft, imported_at) values ('technology', 'imp-tech', 'Imported tech', '{"summary":"A short reviewed summary of the imported technology.","category":"kinetic"}', now())$q$, 'ok:1');
select t.eq('a starter-backed type is not CMS-authoritative before adoption', 'anon', null, $q$select public.cms_type_initialised()::text$q$, '{}');
select t.expect('publishing into an unadopted starter type is refused', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'imp-tech'$q$, 'err:P0001');
select t.eq('...and the live table stays empty', 'anon', null, $q$select count(*) from public.content_published$q$, '0');
select t.expect('editor cannot run the reviewed publish', 'authenticated', :'E', $q$select public.cms_publish_reviewed_import('technology', true)$q$, 'err:42501');
select t.expect('anon cannot run the reviewed publish', 'anon', null, $q$select public.cms_publish_reviewed_import('technology', true)$q$, 'err:42501');
select t.expect('administrator must confirm the review', 'authenticated', :'A', $q$select public.cms_publish_reviewed_import('technology', false)$q$, 'err:P0001');
select t.expect('types without starter content cannot be adopted', 'authenticated', :'A', $q$select public.cms_publish_reviewed_import('article', true)$q$, 'err:P0001');
select t.expect('editor cannot write adoption rows', 'authenticated', :'E', $q$insert into public.cms_type_adoption (type) values ('technology')$q$, 'err:42501');
select t.expect('administrator cannot write adoption rows directly', 'authenticated', :'A', $q$insert into public.cms_type_adoption (type) values ('technology')$q$, 'err:42501');
select t.expect('administrator publishes the reviewed import', 'authenticated', :'A', $q$select public.cms_publish_reviewed_import('technology', true)$q$, 'ok:1');
select t.eq('...the imported item is now live', 'anon', null, $q$select title from public.content_published where slug = 'imp-tech'$q$, 'Imported tech');
select t.eq('...and the type is CMS-authoritative', 'anon', null, $q$select public.cms_type_initialised()::text$q$, '{technology}');
select t.expect('a second reviewed publish is refused', 'authenticated', :'A', $q$select public.cms_publish_reviewed_import('technology', true)$q$, 'err:P0001');
select t.expect('an invalid imported draft aborts the whole step', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft, imported_at) values ('region', 'bad-region', 'Bad region', '{"email":"not-an-email"}', now())$q$, 'ok:1');
select t.expect('...reviewed publish fails', 'authenticated', :'A', $q$select public.cms_publish_reviewed_import('region', true)$q$, 'err:P0001');
select t.eq('...nothing was published and region stays on starter content', 'anon', null, $q$select count(*) from public.content_published where type = 'region'$q$, '0');
-- the older publishing checks below assume these types are already adopted
insert into public.cms_type_adoption (type) values ('project'), ('client'), ('person'), ('setting');

-- publish
select t.expect('editor publishes a valid project', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'alpha' and type = 'project'$q$, 'ok:1');
select t.eq('public sees the published title', 'anon', null, $q$select title from public.content_published where slug = 'alpha' and type = 'project'$q$, 'Alpha');
select t.eq('internal "_" keys are stripped from the public snapshot', 'anon', null, $q$select (data ? '_note')::text from public.content_published where slug = 'alpha' and type = 'project'$q$, 'false');
select t.expect('editor edits the draft', 'authenticated', :'E', $q$update public.content_items set title = 'Alpha EDITED', draft = '{"summary":"Edited summary"}' where slug = 'alpha' and type = 'project'$q$, 'ok:1');
select t.eq('a draft edit does not change the published title', 'anon', null, $q$select title from public.content_published where slug = 'alpha' and type = 'project'$q$, 'Alpha');
select t.eq('a draft edit does not change the published data', 'anon', null, $q$select data ->> 'summary' from public.content_published where slug = 'alpha' and type = 'project'$q$, 'Original summary');
select t.eq('item reports pending changes (version > published_version)', 'authenticated', :'E', $q$select (version > published_version)::text from public.content_items where slug = 'alpha' and type = 'project'$q$, 'true');
select t.expect('editor republishes', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'alpha' and type = 'project'$q$, 'ok:1');
select t.eq('publishing updates the public page data', 'anon', null, $q$select data ->> 'summary' from public.content_published where slug = 'alpha' and type = 'project'$q$, 'Edited summary');
select t.eq('revision history keeps the earlier published version', 'authenticated', :'E', $q$select count(*) from public.content_revisions r join public.content_items i on i.id = r.item_id where i.slug = 'alpha' and i.type = 'project' and r.kind = 'published'$q$, '2');
select t.expect('restore the first draft revision', 'authenticated', :'E', $q$select public.cms_restore_revision(i.id, (select min(id) from public.content_revisions where item_id = i.id and kind = 'draft')) from public.content_items i where slug = 'alpha' and type = 'project'$q$, 'ok:1');
select t.eq('restoring creates a new draft and leaves the live page alone', 'anon', null, $q$select data ->> 'summary' from public.content_published where slug = 'alpha' and type = 'project'$q$, 'Edited summary');
select t.eq('restored draft carries the old content', 'authenticated', :'E', $q$select draft ->> 'summary' from public.content_items where slug = 'alpha' and type = 'project'$q$, 'Original summary');

-- slug change keeps URL working
select t.expect('editor renames the slug', 'authenticated', :'E', $q$update public.content_items set slug = 'alpha-renamed' where slug = 'alpha' and type = 'project'$q$, 'ok:1');
select t.expect('publishing the rename succeeds', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'alpha-renamed'$q$, 'ok:1');
select t.eq('an automatic redirect was created from the old URL', 'anon', null, $q$select target from public.redirects where source_path = '/work/alpha'$q$, '/work/alpha-renamed');

-- unpublish / archive
select t.expect('editor unpublishes', 'authenticated', :'E', $q$select public.cms_unpublish(id) from public.content_items where slug = 'alpha-renamed'$q$, 'ok:1');
select t.eq('unpublished content leaves the public table', 'anon', null, $q$select count(*) from public.content_published where slug = 'alpha-renamed'$q$, '0');
select t.expect('editor archives', 'authenticated', :'E', $q$select public.cms_archive(id) from public.content_items where slug = 'alpha-renamed'$q$, 'ok:1');
select t.expect('archived content cannot be published', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'alpha-renamed'$q$, 'err:P0001');
select t.expect('editor restores from archive', 'authenticated', :'E', $q$select public.cms_restore(id) from public.content_items where slug = 'alpha-renamed'$q$, 'ok:1');
select t.expect('editor cannot hard-delete content', 'authenticated', :'E', $q$delete from public.content_items where slug = 'alpha-renamed'$q$, 'ok:0');
select t.expect('administrator can hard-delete content', 'authenticated', :'A', $q$delete from public.content_items where slug = 'alpha-renamed'$q$, 'ok:1');

-- publish-time validation
select t.expect('testimonial without permission cannot publish', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('testimonial', 't1', 'T1', '{"quote":"A genuinely long quote here.","speaker_name":"N","speaker_role":"R","organisation":"O"}') returning id) select public.cms_publish(id) from i$q$, 'err:P0001');
select t.expect('sample testimonial cannot publish even with permission', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('testimonial', 't2', 'T2', '{"quote":"A genuinely long quote here.","speaker_name":"N","speaker_role":"R","organisation":"O","_permission_confirmed":true,"_sample":true}') returning id) select public.cms_publish(id) from i$q$, 'err:P0001');
select t.expect('approved real testimonial publishes', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('testimonial', 't3', 'T3', '{"quote":"A genuinely long quote here.","speaker_name":"N","speaker_role":"R","organisation":"O","_permission_confirmed":true}') returning id) select public.cms_publish(id) from i$q$, 'ok:1');
select t.eq('permission flag is not exposed publicly', 'anon', null, $q$select (data ? '_permission_confirmed')::text from public.content_published where slug = 't3'$q$, 'false');
select t.expect('direct client needs approval', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('client', 'c1', 'C1', '{"_display_approved":true,"relationship":"direct","attribution":"Delivered directly for C1"}') returning id) select public.cms_publish(id) from i$q$, 'err:P0001');
select t.expect('approved direct client publishes', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('client', 'c2', 'C2', '{"_display_approved":true,"relationship":"direct","attribution":"Delivered directly for C2","_relationship_approved":true}') returning id) select public.cms_publish(id) from i$q$, 'ok:1');
select t.expect('unconfirmed client (name only) publishes', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('client', 'c3', 'C3', '{"_display_approved":true,"relationship":"unconfirmed"}') returning id) select public.cms_publish(id) from i$q$, 'ok:1');
select t.expect('person needs role and department', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('person', 'p0', 'P0', '{}') returning id) select public.cms_publish(id) from i$q$, 'err:P0001');
select t.expect('person with unapproved leadership message publishes', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('person', 'p1', 'P1', '{"role":"CEO","department":"Leadership","message":"Draft words from the CEO"}') returning id) select public.cms_publish(id) from i$q$, 'ok:1');
select t.eq('unapproved leadership message is NOT public', 'anon', null, $q$select (data ? 'message')::text from public.content_published where slug = 'p1'$q$, 'false');
select t.expect('approve the message and republish', 'authenticated', :'E', $q$with u as (update public.content_items set draft = draft || '{"_message_approved":true}' where slug = 'p1' returning id) select public.cms_publish(id) from u$q$, 'ok:1');
select t.eq('approved message is public', 'anon', null, $q$select data ->> 'message' from public.content_published where slug = 'p1'$q$, 'Draft words from the CEO');
select t.expect('region with a bad email cannot publish', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('region', 'r1', 'R1', '{"email":"not-an-email"}') returning id) select public.cms_publish(id) from i$q$, 'err:P0001');

-- ============ redirects
select t.expect('staff add an internal redirect', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/old-a', '/new-a')$q$, 'ok:1');
select t.expect('self redirect rejected', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/loop', '/loop')$q$, 'err:P0001');
select t.expect('redirect loop rejected', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/new-a', '/old-a')$q$, 'err:P0001');
select t.expect('external redirect rejected until the host is allowed', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/ext', 'https://evil.example/phish')$q$, 'err:P0001');
select t.expect('javascript: target rejected by constraint', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/js', 'javascript:alert(1)')$q$, 'err:%');
select t.expect('redirects cannot shadow /admin', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/admin/x', '/')$q$, 'err:23514');
select t.expect('anon cannot write redirects', 'anon', null, $q$insert into public.redirects (source_path, target) values ('/z', '/')$q$, 'err:42501');
select t.expect('allow a host in site settings', 'authenticated', :'A', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('setting', 'site', 'Site', '{"redirect_hosts":["enginious.ae"]}') returning id) select public.cms_publish(id) from i$q$, 'ok:1');
select t.expect('allowed external host now accepted', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/ext2', 'https://enginious.ae/page')$q$, 'ok:1');
select t.expect('protocol-relative //host target rejected', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/pr1', '//evil.example/login')$q$, 'err:%');
select t.expect('userinfo trick https://allowed@evil rejected', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/pr2', 'https://enginious.ae:x@evil.example/')$q$, 'err:%');
select t.expect('backslash trick rejected', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/pr3', 'https://enginious.ae\@evil.example/')$q$, 'err:%');
select t.expect('http (non-TLS) external target rejected', 'authenticated', :'E', $q$insert into public.redirects (source_path, target) values ('/ext3', 'http://enginious.ae/page')$q$, 'err:23514');

-- ============ anon column-level reads and the audit log
select t.expect('anon cannot read redirect notes or authorship', 'anon', null, 'select note from public.redirects', 'err:42501');
select t.expect('anon can read the public redirect columns', 'anon', null, 'select source_path, target, status_code from public.redirects', 'ok:%');
select t.expect('anon cannot read media authorship or private paths', 'anon', null, 'select created_by, original_path from public.media_assets', 'err:42501');
select t.expect('outsider cannot write the audit log', 'authenticated', :'O', $q$select public.cms_audit_log('user.remove', 'admin@test.local', '{}')$q$, 'err:42501');
select t.expect('anon cannot write the audit log', 'anon', null, $q$select public.cms_audit_log('user.remove', 'x', '{}')$q$, 'err:42501');
select t.expect('staff cannot forge an unknown audit action', 'authenticated', :'E', $q$select public.cms_audit_log('root.takeover', 'x', '{}')$q$, 'err:P0001');
select t.expect('staff cannot flood the audit log with huge detail', 'authenticated', :'E', $q$select public.cms_audit_log('content.delete', 'x', jsonb_build_object('a', repeat('x', 5000)))$q$, 'err:P0001');
select t.expect('staff can write a valid audit entry', 'authenticated', :'E', $q$select public.cms_audit_log('content.delete', 'x', '{}')$q$, 'ok:%');

-- ============ enquiries: private, server-written
select t.expect('anon cannot read enquiries', 'anon', null, 'select * from public.enquiries', 'err:42501');
select t.expect('anon cannot insert enquiries', 'anon', null, $q$insert into public.enquiries (reference, submission_id, region, name, email, message) values ('ENQ-AAAAAAAA', gen_random_uuid(), 'uae', 'N', 'n@x.co', 'Hello there friend')$q$, 'err:42501');
select t.expect('outsider cannot insert enquiries', 'authenticated', :'O', $q$insert into public.enquiries (reference, submission_id, region, name, email, message) values ('ENQ-AAAAAAAB', gen_random_uuid(), 'uae', 'N', 'n@x.co', 'Hello there friend')$q$, 'err:42501');
select t.expect('server (service role) stores an enquiry', 'service_role', null, $q$insert into public.enquiries (reference, submission_id, region, name, email, message, technologies) values ('ENQ-TESTAAAA', gen_random_uuid(), 'ksa', 'Visitor', 'v@client.co', 'We want an interactive floor.', '{tri-helix}')$q$, 'ok:1');
select t.eq('outsider sees no enquiries', 'authenticated', :'O', 'select count(*) from public.enquiries', '0');
select t.eq('editor sees the enquiry', 'authenticated', :'E', 'select count(*) from public.enquiries', '1');
select t.expect('editor can triage', 'authenticated', :'E', $q$update public.enquiries set status = 'in_progress'$q$, 'ok:1');
select t.expect('editor cannot edit the message', 'authenticated', :'E', $q$update public.enquiries set message = 'tampered'$q$, 'err:42501');
select t.expect('editor cannot edit notification fields', 'authenticated', :'E', $q$update public.enquiries set notification_status = 'sent'$q$, 'err:42501');
select t.expect('editor cannot delete enquiries', 'authenticated', :'E', 'delete from public.enquiries', 'ok:0');
select t.expect('editor can add an internal note', 'authenticated', :'E', format($q$insert into public.enquiry_notes (enquiry_id, author, body) select id, %L, 'Called the client' from public.enquiries$q$, :'E'), 'ok:1');
select t.expect('editor cannot forge another author on a note', 'authenticated', :'E', format($q$insert into public.enquiry_notes (enquiry_id, author, body) select id, %L, 'forged' from public.enquiries$q$, :'A'), 'err:42501');
select t.expect('anon cannot read notes', 'anon', null, 'select * from public.enquiry_notes', 'err:42501');
select t.eq('outsider cannot see notes', 'authenticated', :'O', 'select count(*) from public.enquiry_notes', '0');
select t.expect('anon cannot read attachment records', 'anon', null, 'select * from public.enquiry_attachments', 'err:42501');
select t.expect('rate limit function is not callable by anon', 'anon', null, $q$select public.rate_limit_hit('k', 3, 60)$q$, 'err:42501');
select t.expect('rate limit function is not callable by editors', 'authenticated', :'E', $q$select public.rate_limit_hit('k', 3, 60)$q$, 'err:42501');
select t.eq('rate limit allows the first 3 hits', 'service_role', null, $q$select (public.rate_limit_hit('ipX', 3, 3600) and public.rate_limit_hit('ipX', 3, 3600) and public.rate_limit_hit('ipX', 3, 3600))::text$q$, 'true');
select t.eq('rate limit blocks the 4th', 'service_role', null, $q$select public.rate_limit_hit('ipX', 3, 3600)::text$q$, 'false');
select t.expect('editor cannot purge enquiries', 'authenticated', :'E', $q$select public.cms_purge_enquiries(30)$q$, 'err:42501');
select t.expect('purge needs at least 30 days', 'authenticated', :'A', $q$select public.cms_purge_enquiries(1)$q$, 'err:P0001');
select t.eq('purge keeps recent enquiries', 'authenticated', :'A', $q$select (public.cms_purge_enquiries(30) ->> 'deleted')$q$, '0');

-- ============ Phase 5: structured enquiry storage and the new content types
select t.expect('server stores 40 technologies with a structured brief', 'service_role', null, $q$insert into public.enquiries (reference, submission_id, region, name, email, message, storage_version, technologies, catalogue_checked, reference_project_slug, reference_project_title, reference_project_state, brief, source_path) select 'ENQ-TESTP5AA', gen_random_uuid(), 'uae', 'V', 'v@x.co', 'Hello there friend', 2, array_agg('t' || g), true, 'expo', 'Expo', 'confirmed', '{"v":1,"city":"Dubai"}', '/project-brief' from generate_series(1, 40) g$q$, 'ok:1');
select t.expect('41 technologies are refused by the database', 'service_role', null, $q$insert into public.enquiries (reference, submission_id, region, name, email, message, technologies) select 'ENQ-TESTP5AB', gen_random_uuid(), 'uae', 'V', 'v@x.co', 'Hello there friend', array_agg('t' || g) from generate_series(1, 41) g$q$, 'err:23514');
select t.expect('an unknown reference state is refused', 'service_role', null, $q$insert into public.enquiries (reference, submission_id, region, name, email, message, reference_project_state) values ('ENQ-TESTP5AC', gen_random_uuid(), 'uae', 'V', 'v@x.co', 'Hello there friend', 'maybe')$q$, 'err:23514');
select t.expect('editor cannot rewrite the stored technologies', 'authenticated', :'E', $q$update public.enquiries set technologies = '{}'$q$, 'err:42501');
select t.expect('editor cannot rewrite the stored brief', 'authenticated', :'E', $q$update public.enquiries set brief = '{}'$q$, 'err:42501');
select t.expect('editor cannot mark an unchecked selection as checked', 'authenticated', :'E', $q$update public.enquiries set catalogue_checked = true$q$, 'err:42501');
select t.expect('administrator cannot rewrite the reference project either', 'authenticated', :'A', $q$update public.enquiries set reference_project_slug = 'other'$q$, 'err:42501');
select t.expect('anon still cannot read enquiries (new columns included)', 'anon', null, 'select brief, technologies_unmatched from public.enquiries', 'err:42501');
select t.expect('editor creates a build stage draft', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('build_stage', 'p5-stage', 'Stage', '{"summary":"S."}')$q$, 'ok:1');
select t.expect('editor creates the Finder record', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('finder', 'experience-finder', 'Finder', '{"enabled":true}')$q$, 'ok:1');
select t.expect('outsider cannot create a build stage', 'authenticated', :'O', $q$insert into public.content_items (type, slug, title, draft) values ('build_stage', 'p5-nope', 'Nope', '{}')$q$, 'err:42501');
select t.eq('a draft Finder record is not public', 'anon', null, $q$select count(*) from public.content_published where type = 'finder'$q$, '0');
select t.expect('editor publishes the Finder record', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where type = 'finder'$q$, 'ok:1');
select t.eq('...now anon reads the published copy', 'anon', null, $q$select count(*) from public.content_published where type = 'finder'$q$, '1');
select t.expect('an unknown content type is still refused', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('gadget', 'x', 'X', '{}')$q$, 'err:23514');
select t.eq('the database knows the 23 link fields', 'authenticated', :'E', 'select count(*) from public.cms_ref_fields()', '23');

-- ============ media
select t.expect('editor registers media', 'authenticated', :'E', $q$insert into public.media_assets (id, kind, status, published, storage_path, width, height, alt, visibility) values ('img-one', 'scene', 'concept', true, 'images/img-one/img', 1600, 900, 'Alt text', 'public')$q$, 'ok:1');
select t.expect('editor registers a private media item', 'authenticated', :'E', $q$insert into public.media_assets (id, kind, status, published, storage_path, width, height, alt, visibility) values ('img-private', 'scene', 'real', true, 'p/img-private', 1600, 900, 'Alt', 'private')$q$, 'ok:1');
select t.eq('public sees published public media only', 'anon', null, 'select count(*) from public.media_assets', '1');
select t.expect('editor cannot delete media directly', 'authenticated', :'E', 'delete from public.media_assets', 'err:42501');
select t.expect('outsider cannot register media', 'authenticated', :'O', $q$insert into public.media_assets (id, kind, status, storage_path, alt) values ('x', 'scene', 'real', 'x', 'x')$q$, 'err:42501');
select t.expect('media referenced by content cannot be deleted', 'authenticated', :'E', $q$with u as (update public.content_items set draft = draft || '{"image":"img-one"}' where slug = 'p1' returning id) select public.cms_delete_media('img-one') from u$q$, 'err:P0001');
select t.expect('unreferenced media can be deleted', 'authenticated', :'E', $q$select public.cms_delete_media('img-private')$q$, 'ok:1');

-- ============ storage policies
select t.expect('anon cannot upload to the public media bucket', 'anon', null, $q$insert into storage.objects (bucket_id, name) values ('media', 'images/a/b.webp')$q$, 'err:42501');
select t.expect('outsider cannot upload to the media bucket', 'authenticated', :'O', $q$insert into storage.objects (bucket_id, name) values ('media', 'images/a/b.webp')$q$, 'err:42501');
select t.expect('editor can upload to the media bucket', 'authenticated', :'E', $q$insert into storage.objects (bucket_id, name) values ('media', 'images/a/b.webp')$q$, 'ok:1');
select t.expect('editor can upload to the private bucket', 'authenticated', :'E', $q$insert into storage.objects (bucket_id, name) values ('private', 'orig/a.jpg')$q$, 'ok:1');
select t.eq('anon cannot list private files', 'anon', null, $q$select count(*) from storage.objects where bucket_id = 'private'$q$, '0');
select t.expect('editor cannot write enquiry attachments (server only)', 'authenticated', :'E', $q$insert into storage.objects (bucket_id, name) values ('enquiry-attachments', 'e/a.pdf')$q$, 'err:42501');
select t.expect('server writes an enquiry attachment', 'service_role', null, $q$insert into storage.objects (bucket_id, name) values ('enquiry-attachments', 'e/a.pdf')$q$, 'ok:1');
select t.eq('editor can read enquiry attachments', 'authenticated', :'E', $q$select count(*) from storage.objects where bucket_id = 'enquiry-attachments'$q$, '1');
select t.eq('outsider cannot read enquiry attachments', 'authenticated', :'O', $q$select count(*) from storage.objects where bucket_id = 'enquiry-attachments'$q$, '0');
select t.eq('anon cannot read enquiry attachments', 'anon', null, $q$select count(*) from storage.objects where bucket_id = 'enquiry-attachments'$q$, '0');
select t.expect('editor cannot delete enquiry attachments', 'authenticated', :'E', $q$delete from storage.objects where bucket_id = 'enquiry-attachments'$q$, 'ok:0');

-- ============ phase 2: slug history, stable link identities, publish safeguards
insert into public.cms_type_adoption (type) values ('technology'), ('solution'), ('region') on conflict do nothing;
select t.expect('editor creates two projects', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('project', 'rel-one', 'Rel One', '{"summary":"One."}'), ('project', 'rel-two', 'Rel Two', '{"summary":"Two."}')$q$, 'ok:2');
select t.expect('...and publishes them', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug in ('rel-one', 'rel-two')$q$, 'ok:2');
select t.eq('slug history records the first slug', 'authenticated', :'E', $q$select count(*) from public.content_slug_history where slug = 'rel-one'$q$, '1');
select t.eq('anon cannot read slug history', 'anon', null, $q$select count(*) from public.content_slug_history$q$, 'err:42501');
select t.eq('outsider sees no slug history', 'authenticated', :'O', $q$select count(*) from public.content_slug_history$q$, '0');
select t.expect('editor cannot write slug history', 'authenticated', :'E', $q$insert into public.content_slug_history (item_id, type, slug) select id, type, 'forged' from public.content_items where slug = 'rel-one'$q$, 'err:42501');

select t.expect('a client linking the projects by slug publishes', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('client', 'rel-client', 'Rel Client', '{"_display_approved":true,"projects":["rel-one","rel-two"]}') returning id) select public.cms_publish(id) from i$q$, 'ok:1');
select t.expect('a draft with a link that matches nothing saves', 'authenticated', :'E', $q$update public.content_items set draft = '{"_display_approved":true,"projects":["rel-one","rel-two","no-such-project"]}' where slug = 'rel-client'$q$, 'ok:1');
select t.expect('a NEW link that matches nothing is refused at publish', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'rel-client'$q$, 'err:P0001');
select t.eq('...the draft itself was saved (drafts are never blocked)', 'authenticated', :'E', $q$select draft -> 'projects' ->> 2 from public.content_items where slug = 'rel-client'$q$, 'no-such-project');
select t.eq('...and the live copy is unchanged', 'anon', null, $q$select jsonb_array_length(data -> 'projects')::text from public.content_published where slug = 'rel-client'$q$, '2');
select t.expect('editor cannot call the guard or the binder internals', 'authenticated', :'E', $q$select public.cms_bind_reference_ids_core()$q$, 'err:42501');
select t.expect('editor cannot run the bulk binder', 'authenticated', :'E', $q$select public.cms_bind_reference_ids()$q$, 'err:42501');
select t.eq('version before binding', 'authenticated', :'E', $q$select version::text || '/' || published_version::text from public.content_items where slug = 'rel-client'$q$, '2/1');
select t.expect('put the valid draft back', 'authenticated', :'E', $q$update public.content_items set draft = '{"_display_approved":true,"projects":["rel-one","rel-two"]}' where slug = 'rel-client'$q$, 'ok:1');
select t.expect('administrator binds stable identities', 'authenticated', :'A', $q$select public.cms_bind_reference_ids()$q$, 'ok:1');
select t.eq('...the draft link now carries the project id', 'authenticated', :'E', $q$select (c.draft #>> '{ref_ids,projects,rel-one}') = (select id::text from public.content_items where slug = 'rel-one') from public.content_items c where c.slug = 'rel-client'$q$, 'true');
select t.eq('...so does the live copy', 'anon', null, $q$select (c.data #>> '{ref_ids,projects,rel-two}') is not null from public.content_published c where c.slug = 'rel-client'$q$, 'true');
select t.eq('...binding is not an edit: no new version', 'authenticated', :'E', $q$select version::text from public.content_items where slug = 'rel-client'$q$, '3');
select t.eq('...slug text and order are untouched', 'authenticated', :'E', $q$select draft ->> 'projects' from public.content_items where slug = 'rel-client'$q$, '["rel-one", "rel-two"]');
select t.expect('an ordinary edit still creates a version', 'authenticated', :'E', $q$update public.content_items set title = 'Rel Client Ltd' where slug = 'rel-client'$q$, 'ok:1');
select t.eq('...version moved', 'authenticated', :'E', $q$select version::text from public.content_items where slug = 'rel-client'$q$, '4');

-- rename a published project: redirect + history; the bound link still passes, a legacy link passes through the redirect
select t.expect('rename and republish a project', 'authenticated', :'E', $q$with u as (update public.content_items set slug = 'rel-one-2026' where slug = 'rel-one' returning id) select public.cms_publish(id) from u$q$, 'ok:1');
select t.eq('history keeps both slugs', 'authenticated', :'E', $q$select count(*) from public.content_slug_history h join public.content_items i on i.id = h.item_id where i.slug = 'rel-one-2026'$q$, '2');
select t.expect('a client with a bound link to the renamed project publishes', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'rel-client'$q$, 'ok:1');
select t.expect('a NEW legacy link to the old slug is accepted through the redirect', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('client', 'rel-client-2', 'Rel Client 2', '{"_display_approved":true,"projects":["rel-one"]}') returning id) select public.cms_publish(id) from i$q$, 'ok:1');
select t.expect('a link bound to a deleted record is refused', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('client', 'rel-client-3', 'Rel Client 3', '{"_display_approved":true,"projects":["rel-two"],"ref_ids":{"projects":{"rel-two":"11111111-1111-4111-8111-111111111111"}}}') returning id) select public.cms_publish(id) from i$q$, 'err:P0001');
-- slug reuse: another project takes the old slug. The binder must not tie legacy text to it.
select t.expect('the redirect is removed and another project takes the old slug', 'authenticated', :'A', $q$delete from public.redirects where source_path = '/work/rel-one'$q$, 'ok:1');
select t.expect('...new project with the reused slug', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('project', 'rel-one', 'A Different Project', '{"summary":"Different."}')$q$, 'ok:1');
select t.expect('binder runs again', 'authenticated', :'A', $q$select public.cms_bind_reference_ids()$q$, 'ok:1');
select t.eq('...the reused slug stays unbound (ambiguous)', 'authenticated', :'E', $q$select (draft #> '{ref_ids,projects}') is null from public.content_items where slug = 'rel-client-2'$q$, 'true');
select t.eq('...and the bound client still points at the renamed project', 'authenticated', :'E', $q$select (c.draft #>> '{ref_ids,projects,rel-one}') = (select id::text from public.content_items where slug = 'rel-one-2026') from public.content_items c where c.slug = 'rel-client'$q$, 'true');
select t.expect('links already live are not re-judged (unrelated edit publishes)', 'authenticated', :'E', $q$with u as (update public.content_items set title = 'Rel Client 2b' where slug = 'rel-client-2' returning id) select public.cms_publish(id) from u$q$, 'ok:1');

-- identity, not slug text, decides what counts as "already live" (final correction pass)
select t.expect('a NEW slug-only link to a reused slug is refused (it could mean either record)', 'authenticated', :'E', $q$with i as (insert into public.content_items (type, slug, title, draft) values ('client', 'rel-client-4', 'Rel Client 4', '{"_display_approved":true,"projects":["rel-one"]}') returning id) select public.cms_publish(id) from i$q$, 'err:P0001');
select t.expect('...the same link with the record chosen (identity) saves', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) select 'client', 'rel-client-4', 'Rel Client 4', jsonb_build_object('_display_approved', true, 'projects', jsonb_build_array('rel-one'), 'ref_ids', jsonb_build_object('projects', jsonb_build_object('rel-one', id::text))) from public.content_items where type = 'project' and slug = 'rel-one'$q$, 'ok:1');
select t.expect('...and publishes', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'rel-client-4'$q$, 'ok:1');
select t.expect('the live link keeps its slug text but its identity is changed to a record that does not exist', 'authenticated', :'E', $q$update public.content_items set draft = jsonb_set(draft, '{ref_ids,projects,rel-one}', '"00000000-0000-4000-8000-00000000dead"') where slug = 'rel-client-4'$q$, 'ok:1');
select t.expect('...refused: same text, different identity is a different link', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'rel-client-4'$q$, 'err:P0001');
select t.eq('...the live copy still carries the original identity', 'authenticated', :'E', $q$select (c.data #>> '{ref_ids,projects,rel-one}') = (select id::text from public.content_items where type = 'project' and slug = 'rel-one') from public.content_published c where c.slug = 'rel-client-4'$q$, 'true');
select t.expect('the identity is changed to another real project (same text)', 'authenticated', :'E', $q$update public.content_items set draft = jsonb_set(draft, '{ref_ids,projects,rel-one}', to_jsonb((select id::text from public.content_items where slug = 'rel-one-2026'))) where slug = 'rel-client-4'$q$, 'ok:1');
select t.expect('...allowed: the new identity exists', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'rel-client-4'$q$, 'ok:1');
-- deleted owners: history outlives the record, so a slug reused after a deletion is still known to be reused
select t.expect('a project is created and linked by slug only', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('project', 'rel-gone', 'Rel Gone', '{"summary":"S."}'), ('client', 'rel-client-5', 'Rel Client 5', '{"projects":["rel-gone"]}')$q$, 'ok:2');
select t.expect('the project is deleted', 'authenticated', :'A', $q$delete from public.content_items where type = 'project' and slug = 'rel-gone'$q$, 'ok:1');
select t.eq('...its slug history is kept', 'authenticated', :'E', $q$select count(*) from public.content_slug_history where type = 'project' and slug = 'rel-gone'$q$, '1');
select t.expect('an unrelated project takes the slug', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('project', 'rel-gone', 'Unrelated Project', '{"summary":"U."}')$q$, 'ok:1');
select t.expect('binder runs', 'authenticated', :'A', $q$select public.cms_bind_reference_ids()$q$, 'ok:1');
select t.eq('...the old link is NOT transferred to the unrelated project', 'authenticated', :'E', $q$select (draft #> '{ref_ids,projects,rel-gone}') is null from public.content_items where slug = 'rel-client-5'$q$, 'true');
select t.expect('...and it cannot be published as it stands', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'rel-client-5'$q$, 'err:P0001');
select t.eq('binding never creates a version or touches other draft fields', 'authenticated', :'E', $q$select version || '/' || (draft ->> 'projects') from public.content_items where slug = 'rel-client-5'$q$, '1/["rel-gone"]');
-- archived records are outside the backfill, exactly as the preflight counts them
select t.expect('an archived client holds a clear slug-only link', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('client', 'rel-archived', 'Rel Archived', '{"_display_approved":true,"projects":["rel-arch-target"]}')$q$, 'ok:1');
select t.expect('...and is archived', 'authenticated', :'E', $q$select public.cms_archive(id) from public.content_items where slug = 'rel-archived'$q$, 'ok:1');
select t.expect('then a project takes that slug for the first time (so the link is clear, and still unbound)', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('project', 'rel-arch-target', 'Rel Arch Target', '{"summary":"T."}')$q$, 'ok:1');
select t.expect('binder runs over it', 'authenticated', :'A', $q$select public.cms_bind_reference_ids()$q$, 'ok:1');
select t.eq('...the archived record is left untouched', 'authenticated', :'E', $q$select status || '/' || (draft ? 'ref_ids')::text from public.content_items where slug = 'rel-archived'$q$, 'archived/false');
select t.expect('the record is restored to draft', 'authenticated', :'E', $q$select public.cms_restore(id) from public.content_items where slug = 'rel-archived'$q$, 'ok:1');
select t.expect('binder runs again after the restore', 'authenticated', :'A', $q$select public.cms_bind_reference_ids()$q$, 'ok:1');
select t.eq('...now its clear link is bound', 'authenticated', :'E', $q$select (c.draft #>> '{ref_ids,projects,rel-arch-target}') = (select id::text from public.content_items where slug = 'rel-arch-target') from public.content_items c where c.slug = 'rel-archived'$q$, 'true');
-- bucket limits as they were before the media migration are kept for the rollback
select t.eq('the earlier bucket limits were recorded', 'service_role', null, $q$select string_agg(bucket || '=' || file_size_limit, ',' order by bucket) from public.cms_bucket_limits_before_phase2$q$, 'documents=15728640,media=4194304,private=15728640');
select t.expect('staff cannot read or change that record', 'authenticated', :'A', $q$select * from public.cms_bucket_limits_before_phase2$q$, 'err:42501');

-- categories
select t.eq('live categories are the built-in list while Site settings has none', 'authenticated', :'E', $q$select array_to_string(public.cms_live_tech_categories(), ',')$q$, 'kinetic,interactive,immersive,ai,robotics,games');
select t.eq('category keys follow the label rule', 'authenticated', :'E', $q$select array_to_string(public.cms_tech_category_keys('[{"label":" Sound & Light "},{"label":"Kinetic","key":"kinetic"},{"label":""},{"label":"Dup","key":"Kinetic"}]'), ',')$q$, 'sound-and-light,kinetic');
select t.expect('a technology with an unknown category saves as a draft', 'authenticated', :'E', $q$insert into public.content_items (type, slug, title, draft) values ('technology', 'cat-tech', 'Cat Tech', '{"summary":"S.","category":"holograms"}')$q$, 'ok:1');
select t.expect('...but cannot be published', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'cat-tech'$q$, 'err:P0001');
select t.expect('Site settings adds the category (draft only)', 'authenticated', :'E', $q$update public.content_items set draft = draft || '{"technology_categories":[{"label":"Kinetic","key":"kinetic"},{"label":"Holograms"}]}' where type = 'setting' and slug = 'site'$q$, 'ok:1');
select t.expect('...still refused: only PUBLISHED settings count', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'cat-tech'$q$, 'err:P0001');
select t.expect('publish Site settings', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where type = 'setting' and slug = 'site'$q$, 'ok:1');
select t.expect('...now the technology publishes', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where slug = 'cat-tech'$q$, 'ok:1');
select t.expect('settings draft drops a category that is in use', 'authenticated', :'E', $q$update public.content_items set draft = draft || '{"technology_categories":[{"label":"Kinetic","key":"kinetic"}]}' where type = 'setting' and slug = 'site'$q$, 'ok:1');
select t.expect('...and cannot be published', 'authenticated', :'E', $q$select public.cms_publish(id) from public.content_items where type = 'setting' and slug = 'site'$q$, 'err:P0001');
select t.eq('...the live category list is unchanged', 'authenticated', :'E', $q$select array_to_string(public.cms_live_tech_categories(), ',')$q$, 'kinetic,holograms');
select t.expect('an unrelated edit to a live technology whose category is valid publishes', 'authenticated', :'E', $q$with u as (update public.content_items set title = 'Cat Tech 2' where slug = 'cat-tech' returning id) select public.cms_publish(id) from u$q$, 'ok:1');


-- ============ report
select case when ok then 'PASS' else 'FAIL' end as result, name, case when ok then '' else 'got ' || got end as detail from t.results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
