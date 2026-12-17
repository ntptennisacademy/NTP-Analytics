-- Owner-managed in-app campaigns. These rows are deliberately server-only:
-- authenticated clients read and write them through analytics-access, which
-- verifies the caller and enforces the owner/admin role.
create table if not exists public.analytics_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  message text not null check (char_length(message) between 1 and 500),
  image_path text check (image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.(jpg|png|webp)$'),
  image_alt text check (image_alt is null or char_length(image_alt) between 1 and 150),
  cta_label text check (cta_label is null or char_length(cta_label) between 1 and 40),
  cta_url text check (cta_url is null or (char_length(cta_url) <= 500 and cta_url ~ '^https://[^[:space:]]+$')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint analytics_campaigns_cta_pair check ((cta_label is null) = (cta_url is null)),
  constraint analytics_campaigns_image_pair check ((image_path is null) = (image_alt is null)),
  constraint analytics_campaigns_time_order check (ends_at is null or ends_at > starts_at)
);

-- Upgrade an existing campaign table created before artwork support.
alter table public.analytics_campaigns
  add column if not exists image_path text,
  add column if not exists image_alt text;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'analytics_campaigns_image_path_format'
      and conrelid = 'public.analytics_campaigns'::regclass
  ) then
    alter table public.analytics_campaigns add constraint analytics_campaigns_image_path_format
      check (image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.(jpg|png|webp)$');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'analytics_campaigns_image_alt_length'
      and conrelid = 'public.analytics_campaigns'::regclass
  ) then
    alter table public.analytics_campaigns add constraint analytics_campaigns_image_alt_length
      check (image_alt is null or char_length(image_alt) between 1 and 150);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'analytics_campaigns_image_pair'
      and conrelid = 'public.analytics_campaigns'::regclass
  ) then
    alter table public.analytics_campaigns add constraint analytics_campaigns_image_pair
      check ((image_path is null) = (image_alt is null));
  end if;
end $$;

create index if not exists analytics_campaigns_active_schedule_idx
  on public.analytics_campaigns (active, starts_at, ends_at);
create index if not exists analytics_campaigns_created_by_idx
  on public.analytics_campaigns (created_by);
create index if not exists analytics_campaigns_updated_by_idx
  on public.analytics_campaigns (updated_by);

alter table public.analytics_campaigns enable row level security;
revoke all on table public.analytics_campaigns from anon, authenticated;
grant all on table public.analytics_campaigns to service_role;

drop policy if exists analytics_campaigns_no_client_access on public.analytics_campaigns;
create policy analytics_campaigns_no_client_access
  on public.analytics_campaigns
  for all
  to anon, authenticated
  using (false)
  with check (false);

-- Campaign artwork is public marketing media, but uploads and deletion are
-- restricted to a verified Analytics owner/admin and their own UUID folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'analytics-campaigns',
  'analytics-campaigns',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_analytics_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.analytics_admins
    where user_id = (select auth.uid())
      and role in ('owner', 'admin')
  );
$$;

revoke all on function private.is_analytics_admin() from public;
grant execute on function private.is_analytics_admin() to authenticated;

drop policy if exists analytics_campaign_images_owner_insert on storage.objects;
create policy analytics_campaign_images_owner_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'analytics-campaigns'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_analytics_admin())
  );

drop policy if exists analytics_campaign_images_owner_select on storage.objects;
create policy analytics_campaign_images_owner_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'analytics-campaigns'
    and (select private.is_analytics_admin())
  );

drop policy if exists analytics_campaign_images_owner_delete on storage.objects;
create policy analytics_campaign_images_owner_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'analytics-campaigns'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_analytics_admin())
  );
