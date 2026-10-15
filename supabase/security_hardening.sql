-- NTP Analytics production security hardening.
-- Apply after schema.sql and membership_demo.sql.

create schema if not exists analytics_private;
revoke all on schema analytics_private from public, anon, authenticated;

create or replace function analytics_private.create_free_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.analytics_subscriptions (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function analytics_private.create_free_subscription()
  from public, anon, authenticated;

drop trigger if exists analytics_create_free_subscription on auth.users;
create trigger analytics_create_free_subscription
after insert on auth.users
for each row execute function analytics_private.create_free_subscription();

insert into public.analytics_subscriptions (user_id)
select id from auth.users
on conflict (user_id) do nothing;

create or replace function public.analytics_enforce_free_player_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  member_active boolean;
  saved_player_count integer;
begin
  if new.owner_id is distinct from (select auth.uid()) then
    raise exception 'Players can only be created for the signed-in account.';
  end if;

  if new.is_saved and (tg_op = 'INSERT' or not old.is_saved) then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.owner_id::text, 732394)
    );

    select exists (
      select 1 from public.analytics_subscriptions subscription
      where subscription.user_id = new.owner_id
        and subscription.plan = 'member'
        and subscription.status = 'active'
        and (subscription.current_period_end is null or subscription.current_period_end > now())
    ) into member_active;

    if not member_active then
      select count(*) into saved_player_count
      from public.analytics_players player
      where player.owner_id = new.owner_id and player.is_saved;

      if saved_player_count >= 1 then
        raise exception 'Free accounts can save one player profile. Upgrade to save more.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.analytics_enforce_free_player_limit()
  from public, anon;
grant execute on function public.analytics_enforce_free_player_limit()
  to authenticated;

create or replace function public.analytics_enforce_free_match_format()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  member_active boolean;
  format_changed boolean;
begin
  if new.owner_id is distinct from (select auth.uid()) then
    raise exception 'Matches can only be created for the signed-in account.';
  end if;

  format_changed := tg_op = 'INSERT';
  if tg_op = 'UPDATE' then
    format_changed := (new.config -> 'setsToWin') is distinct from (old.config -> 'setsToWin');
  end if;

  if format_changed and coalesce(new.config ->> 'setsToWin', '1') <> '1' then
    select exists (
      select 1 from public.analytics_subscriptions subscription
      where subscription.user_id = new.owner_id
        and subscription.plan = 'member'
        and subscription.status = 'active'
        and (subscription.current_period_end is null or subscription.current_period_end > now())
    ) into member_active;

    if not member_active then
      raise exception 'Free accounts can create one-set matches. Upgrade for other formats.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.analytics_enforce_free_match_format()
  from public, anon;
grant execute on function public.analytics_enforce_free_match_format()
  to authenticated;

create table if not exists public.analytics_sso_redemptions (
  code_hash text primary key check (char_length(code_hash) = 64),
  user_id uuid not null references auth.users(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  expires_at timestamptz not null
);

alter table public.analytics_sso_redemptions enable row level security;
revoke all on table public.analytics_sso_redemptions from public, anon, authenticated;
grant select, insert, delete on table public.analytics_sso_redemptions to service_role;

drop policy if exists analytics_sso_redemptions_server_only
  on public.analytics_sso_redemptions;
create policy analytics_sso_redemptions_server_only
  on public.analytics_sso_redemptions for all to anon, authenticated
  using (false)
  with check (false);

create index if not exists analytics_sso_redemptions_expiry_idx
  on public.analytics_sso_redemptions (expires_at);
create index if not exists analytics_sso_redemptions_user_idx
  on public.analytics_sso_redemptions (user_id);
