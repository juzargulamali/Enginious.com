-- PR #32 owner corrections: approval policy enforced where staff write and publish, and one atomic revision restore.
-- Additive. Applying this file changes no live (published) content. It does withdraw, in the DRAFT of Site settings only, any approval that no
-- administrator granted through the new function (see "Backfill"); the live site keeps showing what it shows until the next publication.
--   1. Approval state is owned by the database: draft key "_approvals" ({"figures":{<figure id>:<what was approved>},"privacy":<what was approved>}).
--      Internal ("_" keys never reach content_published). Nobody can write it; a trigger recomputes it from the stored row on every write.
--   2. content_items_a_site_approvals (before insert or update, Site settings only): an "approved" figure or privacy notice survives a write
--      ONLY while it is exactly what an administrator approved (stored label/value/kind/suffix/note; the wording of the notice and retention text).
--      Everything else (a forged flag, a copied ledger, a restore, an import, an edited claim, a new row) comes back "not approved" / Provisional.
--      Ordinary saves of unrelated settings, reordering and untouched rows keep their approvals. Applies to editors, administrators and
--      service_role alike; only cms_approve_site_setting (running as its owner) can grant.
--   3. cms_approve_site_setting(uuid, integer, text, text): administrator only; locks (publish lock, then the row), requires the version the
--      administrator saw, validates the saved figure / complete privacy pair, records exactly what was approved.
--   4. cms_restore_revision(uuid, bigint, integer default null): one statement, same lock order as publication; restoring Site settings
--      discards figure and privacy approvals in the same transaction; an expected version turns a stale restore into a conflict.
--   5. cms_publish_guard: the previous guard (renamed cms_publish_guard_base) plus "no approval without an administrator approving this exact saved
--      version", so bulk publish, reviewed import and every other route through cms_publish refuse legacy or unbacked approvals.
-- Rollback: supabase/rollback/site_approvals_rollback.sql (tested by scripts/test/site-approvals-release.sh); docs/cms-setup.md "Site approvals release".
begin;

do $prereq$
begin
  if to_regprocedure('public.cms_publish_guard_base(uuid)') is not null then
    raise exception 'ABORTED: cms_publish_guard_base already exists (this migration was applied before, or a partial run is present). Run supabase/preflight/site_approvals_preflight.sql and read docs/cms-setup.md before retrying. Nothing was changed.' using errcode = 'P0001';
  end if;
  if to_regprocedure('public.cms_publish_guard(uuid)') is null or to_regprocedure('public.cms_publish_core(uuid)') is null
     or to_regprocedure('public.cms_restore_revision(uuid,bigint)') is null or to_regclass('public.content_items') is null then
    raise exception 'ABORTED: apply 20261221000000_client_activation.sql (and earlier migrations) first. Nothing was changed.' using errcode = 'P0001';
  end if;
end
$prereq$;

-- ------------------------------------------------------------------------------------------------ what an approval covers
create or replace function public.cms_figure_material(r jsonb)
returns text language sql immutable set search_path = '' as $$
  select concat_ws(E'\x01',
    lower(regexp_replace(btrim(left(btrim(coalesce(r ->> 'label', '')), 200)), '\s+', ' ', 'g')),
    coalesce(r ->> 'value', ''),
    case when r ->> 'kind' = 'year' then 'year' else 'number' end,
    case when r ->> 'suffix' = '+' then '+' else '' end,
    left(btrim(coalesce(r ->> 'unit', '')), 200))
$$;

create or replace function public.cms_privacy_material(d jsonb)
returns text language sql immutable set search_path = '' as $$
  select btrim(replace(coalesce(d ->> 'privacy_notice_text', ''), E'\r\n', E'\n')) || E'\x01' || btrim(replace(coalesce(d ->> 'privacy_retention_text', ''), E'\r\n', E'\n'))
$$;

create or replace function public.cms_privacy_pair_complete(d jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select btrim(coalesce(d ->> 'privacy_notice_text', '')) <> '' and btrim(coalesce(d ->> 'privacy_retention_text', '')) <> ''
$$;

-- Why one figure cannot be approved (the rules the application shows the editor; the database repeats them so a direct call cannot bypass them).
create or replace function public.cms_figure_problem(r jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare label text := btrim(coalesce(r ->> 'label', '')); unit text := btrim(coalesce(r ->> 'unit', '')); v numeric; yr integer := extract(year from now() at time zone 'utc')::integer;
begin
  if label = '' then return 'Add a label.'; end if;
  if char_length(label) > 40 then return 'The label is longer than 40 characters.'; end if;
  if label ~ '[<>]|https?:|www\.' then return 'The label cannot contain markup or links.'; end if;
  if jsonb_typeof(r -> 'value') is distinct from 'number' then return 'Enter the value as a whole number.'; end if;
  v := (r ->> 'value')::numeric;
  if v <> trunc(v) then return 'Use a whole number, with no decimals.'; end if;
  if v <= 0 then return 'The value must be greater than zero.'; end if;
  if r ->> 'kind' = 'year' then
    if v < 1900 or v > yr then return format('A year must be between 1900 and %s.', yr); end if;
    if r ->> 'suffix' = '+' then return 'A year cannot have a plus sign.'; end if;
  elsif v > 9999999 then return 'The value is too large.'; end if;
  if char_length(unit) > 40 then return 'The note is longer than 40 characters.'; end if;
  if unit ~ '[<>]|https?:|www\.' then return 'The note cannot contain markup or links.'; end if;
  if coalesce(r ->> 'suffix', '') not in ('', '+') then return 'The suffix must be empty or a plus sign.'; end if;
  return '';
end $$;

-- ------------------------------------------------------------------------------------------------ the one rule, as a pure function
-- Given the stored draft (p_old) and what is being written (p_new): keep an approval only while it is exactly what was approved.
create or replace function public.cms_site_approvals_apply(p_old jsonb, p_new jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  shadow jsonb := coalesce(p_old -> '_approvals', '{}'::jsonb); sf jsonb := coalesce(shadow -> 'figures', '{}'::jsonb);
  d jsonb := coalesce(p_new, '{}'::jsonb) - '_approvals' - '_figures_approved' - '_privacy_text_hash';
  r jsonb; res jsonb := '[]'::jsonb; keep jsonb := '{}'::jsonb; seen text[] := '{}'; rid text; psh text := shadow ->> 'privacy'; pkeep text;
begin
  if jsonb_typeof(d -> 'company_figures') = 'array' then
    for r in select e from jsonb_array_elements(d -> 'company_figures') e loop
      if jsonb_typeof(r) = 'object' then
        rid := r ->> 'id';
        if r -> 'approved' = 'true'::jsonb and rid is not null and not (rid = any (seen)) and sf ->> rid is not distinct from public.cms_figure_material(r) then
          keep := keep || jsonb_build_object(rid, sf ->> rid);
        else
          r := r || '{"approved": false}'::jsonb;
        end if;
        if rid is not null then seen := array_append(seen, rid); end if;
      end if;
      res := res || jsonb_build_array(r);
    end loop;
    d := jsonb_set(d, '{company_figures}', res);
  end if;
  if d ->> 'privacy_status' = 'approved' then
    if psh is not null and public.cms_privacy_pair_complete(d) and psh = public.cms_privacy_material(d) then pkeep := psh;
    else d := d || '{"privacy_status": "provisional"}'::jsonb; end if;
  end if;
  if keep <> '{}'::jsonb or pkeep is not null then
    d := d || jsonb_build_object('_approvals', jsonb_strip_nulls(jsonb_build_object('figures', keep, 'privacy', pkeep)));
  end if;
  return d;
end $$;

-- Every approval removed (restore, and the backfill below).
create or replace function public.cms_site_approvals_clear(p_data jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare d jsonb := coalesce(p_data, '{}'::jsonb) - '_approvals' - '_figures_approved' - '_privacy_text_hash';
begin
  if jsonb_typeof(d -> 'company_figures') = 'array' then
    d := jsonb_set(d, '{company_figures}', coalesce((select jsonb_agg(case when jsonb_typeof(e) = 'object' then e || '{"approved": false}'::jsonb else e end) from jsonb_array_elements(d -> 'company_figures') e), '[]'::jsonb));
  end if;
  if d ->> 'privacy_status' = 'approved' then d := d || '{"privacy_status": "provisional"}'::jsonb; end if;
  return d;
end $$;

-- What is wrong with the approvals in a draft as it stands (empty when every approved item is backed by an administrator's approval).
create or replace function public.cms_site_approval_problems(p_draft jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare r jsonb; out text[] := '{}'; sf jsonb := coalesce(p_draft -> '_approvals' -> 'figures', '{}'::jsonb); seen text[] := '{}'; rid text;
begin
  if jsonb_typeof(p_draft -> 'company_figures') = 'array' then
    for r in select e from jsonb_array_elements(p_draft -> 'company_figures') e loop
      if jsonb_typeof(r) = 'object' and r -> 'approved' = 'true'::jsonb then
        rid := r ->> 'id';
        if rid is null or rid = any (seen) or sf ->> rid is distinct from public.cms_figure_material(r) then
          out := array_append(out, format('The company figure "%s" is marked approved, but no administrator approved this exact saved version.', left(coalesce(r ->> 'label', ''), 40)));
        end if;
        if rid is not null then seen := array_append(seen, rid); end if;
      end if;
    end loop;
  end if;
  if p_draft ->> 'privacy_status' = 'approved' and (not public.cms_privacy_pair_complete(p_draft) or p_draft -> '_approvals' ->> 'privacy' is distinct from public.cms_privacy_material(p_draft)) then
    out := array_append(out, 'The privacy notice is marked approved, but no administrator approved this exact saved wording.');
  end if;
  return out;
end $$;

-- ------------------------------------------------------------------------------------------------ the guard on every write
-- SECURITY INVOKER on purpose: current_user is the role that issued the write (authenticated, service_role, ...), or the owner of
-- cms_approve_site_setting when that function writes. A caller who sets the switch below still cannot use it, because the check also needs the owner role.
create or replace function public.content_items_site_approvals()
returns trigger language plpgsql set search_path = '' as $$
declare old_d jsonb := '{}'::jsonb;
begin
  if tg_op = 'UPDATE' then
    if old.type = 'setting' and old.slug = 'site' then old_d := old.draft; end if;
    if not ((new.type = 'setting' and new.slug = 'site') or (old.type = 'setting' and old.slug = 'site')) then return new; end if;
    if coalesce(current_setting('app.cms_site_approval', true), '') = 'on' and current_user not in ('authenticated', 'anon', 'service_role', 'authenticator') then return new; end if;
  elsif not (new.type = 'setting' and new.slug = 'site') then return new;
  end if;
  new.draft := public.cms_site_approvals_apply(old_d, new.draft);
  return new;
end $$;
create trigger content_items_a_site_approvals before insert or update on public.content_items
  for each row execute function public.content_items_site_approvals();

-- ------------------------------------------------------------------------------------------------ explicit administrator approval
create or replace function public.cms_approve_site_setting(p_id uuid, p_expected_version integer, p_kind text, p_row_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare it public.content_items; d jsonb; r jsonb; problem text; sh jsonb; new_version integer;
begin
  perform public.cms_assert_staff();
  if not public.cms_is_administrator() then raise exception 'Only an administrator can approve this.' using errcode = '42501'; end if;
  if p_kind not in ('figure', 'privacy') then raise exception 'validation: Unknown approval kind.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  select * into it from public.content_items where id = p_id for update;
  if not found or it.type <> 'setting' or it.slug <> 'site' then raise exception 'Item not found.' using errcode = 'P0002'; end if;
  if it.version is distinct from p_expected_version then
    raise exception 'conflict: Someone saved changes after you opened this page. Reload and review what is saved before approving.' using errcode = '40001';
  end if;
  d := it.draft; sh := coalesce(d -> '_approvals', '{}'::jsonb);
  if p_kind = 'figure' then
    select e into r from jsonb_array_elements(coalesce(d -> 'company_figures', '[]'::jsonb)) e where e ->> 'id' = p_row_id limit 1;
    if r is null then raise exception 'validation: That figure is not in the saved draft. Save it first.' using errcode = 'P0001'; end if;
    problem := public.cms_figure_problem(r);
    if problem <> '' then raise exception 'validation: It cannot be approved yet: %', problem using errcode = 'P0001'; end if;
    d := jsonb_set(d, '{company_figures}', (select jsonb_agg(case when e ->> 'id' = p_row_id then e || '{"approved": true}'::jsonb else e end) from jsonb_array_elements(d -> 'company_figures') e));
    sh := jsonb_set(sh, '{figures}', coalesce(sh -> 'figures', '{}'::jsonb) || jsonb_build_object(p_row_id, public.cms_figure_material(r)), true);
  else
    if not public.cms_privacy_pair_complete(d) then raise exception 'validation: Write both the notice and the retention wording, save, then approve. A partial or empty pair cannot be approved.' using errcode = 'P0001'; end if;
    d := d || '{"privacy_status": "approved"}'::jsonb;
    sh := sh || jsonb_build_object('privacy', public.cms_privacy_material(d));
  end if;
  perform set_config('app.cms_site_approval', 'on', true);
  update public.content_items set draft = (d - '_approvals') || jsonb_build_object('_approvals', sh) where id = p_id returning version into new_version;
  perform set_config('app.cms_site_approval', 'off', true);
  perform public.cms_audit_log('content.approve', p_kind || ':' || coalesce(p_row_id, 'privacy'), jsonb_build_object('item', p_id, 'version', new_version));
  return jsonb_build_object('version', new_version, 'privacy_status', d ->> 'privacy_status', 'company_figures', coalesce(d -> 'company_figures', '[]'::jsonb));
end $$;
revoke all on function public.cms_approve_site_setting(uuid, integer, text, text) from public, anon;
grant execute on function public.cms_approve_site_setting(uuid, integer, text, text) to authenticated;

-- The application asks this before it offers approvals or a Site settings restore, so an older database shows a setup message instead of a broken action.
create or replace function public.cms_site_approvals_ready()
returns boolean language sql stable security definer set search_path = '' as $$ select true $$;
revoke all on function public.cms_site_approvals_ready() from public, anon;
grant execute on function public.cms_site_approvals_ready() to authenticated;

-- ------------------------------------------------------------------------------------------------ atomic revision restore
drop function if exists public.cms_restore_revision(uuid, bigint);
create or replace function public.cms_restore_revision(p_id uuid, p_revision_id bigint, p_expected_version integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare it public.content_items; r public.content_revisions; d jsonb;
begin
  perform public.cms_assert_staff();
  -- Lock order everywhere: 1) the publish advisory lock, 2) the record row. Revision and version are read UNDER the row lock.
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  select * into it from public.content_items where id = p_id for update;
  if not found then raise exception 'Item not found.' using errcode = 'P0002'; end if;
  select * into r from public.content_revisions where id = p_revision_id and item_id = p_id;
  if not found then raise exception 'Revision not found.' using errcode = 'P0002'; end if;
  if p_expected_version is not null and it.version <> p_expected_version then
    raise exception 'conflict: This item was saved after you opened the page, so the restore was not applied. Reload to see the current version.' using errcode = '40001';
  end if;
  d := r.data;
  -- A restored Site settings draft never carries an approval: an old revision may hold approvals withdrawn since. Same statement, same transaction.
  if it.type = 'setting' and it.slug = 'site' then d := public.cms_site_approvals_clear(d); end if;
  -- Restores the content and title as a NEW draft version (slug is left alone so URLs do not change by accident).
  update public.content_items set draft = d, title = r.title where id = p_id;
end $$;
revoke all on function public.cms_restore_revision(uuid, bigint, integer) from public, anon;
grant execute on function public.cms_restore_revision(uuid, bigint, integer) to authenticated;

-- ------------------------------------------------------------------------------------------------ the final locked publication path
alter function public.cms_publish_guard(uuid) rename to cms_publish_guard_base;
revoke all on function public.cms_publish_guard_base(uuid) from public, anon, authenticated;
create or replace function public.cms_publish_guard(p_id uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare problems text[]; it public.content_items;
begin
  problems := public.cms_publish_guard_base(p_id);
  select * into it from public.content_items where id = p_id;
  if found and it.type = 'setting' and it.slug = 'site' then problems := problems || public.cms_site_approval_problems(it.draft); end if;
  return problems;
end $$;
revoke all on function public.cms_publish_guard(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------------------------------------ Backfill (draft only; the live copy is not touched)
-- An approval flag that exists today was not granted through cms_approve_site_setting, so it is withdrawn in the draft. Each such row is saved as a
-- new draft version (history kept). Administrators approve the saved figures and wording again; nothing is approved here.
do $backfill$
declare n integer;
begin
  update public.content_items i set draft = public.cms_site_approvals_apply('{}'::jsonb, i.draft)
   where i.type = 'setting' and i.slug = 'site' and public.cms_site_approvals_apply('{}'::jsonb, i.draft) is distinct from i.draft;
  get diagnostics n = row_count;
  if n > 0 then perform set_config('app.cms_backfill_rows', n::text, true); end if;
end
$backfill$;

commit;
