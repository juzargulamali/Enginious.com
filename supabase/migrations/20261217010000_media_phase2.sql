-- Media library, phase 2: duplicate detection and larger direct uploads.
--
--   media_assets.content_hash   sha-256 (hex) of the file exactly as it was uploaded. Lets the library say "this file is already
--                               here" on upload and "possible duplicate of ..." on an asset. Nullable: older rows have none.
--                               Staff only: the column is NOT granted to anon (public reads use a column list).
--   bucket limits               `private` and `documents` rise from 15 MB to 25 MB, so a large photograph or PDF can be sent
--                               from the browser straight to private storage and processed there (the app's request body is
--                               limited to about 4.5 MB). `media` (processed WebP only) stays at 4 MB.
--   cms_media_limits()          staff-only: what the buckets accept right now, so the app states the real limit in its messages.
--
-- The app works WITHOUT this migration: it saves without the fingerprint, compares size and dimensions instead, and keeps to
-- the 15 MB limits (saying so when a file is too large). Safe to run more than once. No data is rewritten or removed.

-- Prerequisite check: stop with a clear message instead of failing half way through.
do $prereq$
declare missing text[] := '{}';
begin
  if to_regclass('public.media_assets') is null then missing := array_append(missing, 'public.media_assets'); end if;
  if to_regclass('storage.buckets') is null then missing := array_append(missing, 'storage.buckets (Supabase Storage)'); end if;
  if to_regprocedure('public.cms_is_staff()') is null then missing := array_append(missing, 'public.cms_is_staff() (20261005000000_cms_roles.sql)'); end if;
  if to_regprocedure('public.cms_assert_staff()') is null then missing := array_append(missing, 'public.cms_assert_staff()'); end if;
  if to_regclass('public.media_assets') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'media_assets' and column_name = 'original_path') then
    missing := array_append(missing, 'public.media_assets.original_path (20261005020000_media_storage.sql)');
  end if;
  if cardinality(missing) > 0 then
    raise exception 'ABORTED: earlier migrations are missing (20261005000000_cms_roles.sql / 20261005020000_media_storage.sql): %. Apply the earlier migrations in order first (docs/cms-setup.md). Nothing was changed.', array_to_string(missing, ', ') using errcode = 'P0001';
  end if;
end
$prereq$;

-- ---------------------------------------------------------------- fingerprint of the uploaded file
alter table public.media_assets add column if not exists content_hash text;
alter table public.media_assets drop constraint if exists media_assets_content_hash_check;
alter table public.media_assets add constraint media_assets_content_hash_check check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$');
create index if not exists media_assets_content_hash_idx on public.media_assets (content_hash) where content_hash is not null;
comment on column public.media_assets.content_hash is 'sha-256 (hex) of the original upload; used only to warn about duplicate files. Not public.';
-- anon keeps its explicit column list from 20261005020000 (no content_hash); staff read it through their table-level grant and RLS.

-- ---------------------------------------------------------------- larger direct uploads
-- The limits as they were before this migration, kept so a rollback restores the real earlier values rather than an assumed
-- 15 MB. Written once: running the migration again does not overwrite it. NULL means the bucket had no limit of its own.
create table if not exists public.cms_bucket_limits_before_phase2 (
  bucket          text primary key,
  file_size_limit bigint,
  recorded_at     timestamptz not null default now()
);
alter table public.cms_bucket_limits_before_phase2 enable row level security;  -- no policies: owner and service role only
revoke all on public.cms_bucket_limits_before_phase2 from public, anon, authenticated;
insert into public.cms_bucket_limits_before_phase2 (bucket, file_size_limit)
  select id, file_size_limit from storage.buckets where id in ('media', 'private', 'documents') on conflict (bucket) do nothing;

-- Only ever raises a limit, so running this after someone set a higher one by hand does not lower it.
update storage.buckets set file_size_limit = greatest(coalesce(file_size_limit, 0), 26214400) where id in ('private', 'documents') and file_size_limit is not null;

create or replace function public.cms_media_limits()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.cms_assert_staff();
  return (select jsonb_object_agg(b.id, coalesce(b.file_size_limit, 52428800)) from storage.buckets b where b.id in ('media', 'documents', 'private'));
end $$;
revoke all on function public.cms_media_limits() from public, anon;
grant execute on function public.cms_media_limits() to authenticated;

-- Ask the API to notice the new column and function straight away.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- ROLLBACK (run by hand only if this migration must be undone)
-- The app keeps working after a rollback (it falls back exactly as it does before the migration). Files larger than 15 MB that
-- were already uploaded stay where they are; only NEW uploads are limited again.
--
--   drop function if exists public.cms_media_limits();
--   -- Put back the limits recorded before the migration (compare with section 5 of the preflight output kept with the backup):
--   select * from public.cms_bucket_limits_before_phase2;
--   update storage.buckets b set file_size_limit = s.file_size_limit from public.cms_bucket_limits_before_phase2 s where b.id = s.bucket;
--   drop table if exists public.cms_bucket_limits_before_phase2;
--   drop index if exists public.media_assets_content_hash_idx;
--   alter table public.media_assets drop constraint if exists media_assets_content_hash_check;
--   alter table public.media_assets drop column if exists content_hash;
--   notify pgrst, 'reload schema';
