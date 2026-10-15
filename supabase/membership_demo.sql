-- NTP Analytics membership and Billplz payment records.
-- The browser may read only its own status. Only trusted server code can
-- activate a membership or write payment events.

create table public.analytics_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'member')),
  status text not null default 'inactive'
    check (status in ('inactive', 'pending', 'active', 'past_due', 'cancelled')),
  provider text check (provider is null or provider in ('billplz', 'billplz_demo')),
  provider_customer_id text,
  provider_bill_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.analytics_payment_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('billplz', 'billplz_demo')),
  provider_bill_id text not null,
  checkout_url text,
  amount integer not null check (amount > 0),
  currency text not null default 'MYR' check (currency = 'MYR'),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'cancelled')),
  paid_at timestamptz,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_bill_id)
);

create index analytics_payment_events_user_created_idx
  on public.analytics_payment_events (user_id, created_at desc);

alter table public.analytics_subscriptions enable row level security;
alter table public.analytics_payment_events enable row level security;

revoke all on table public.analytics_subscriptions, public.analytics_payment_events
  from anon, authenticated;
grant select on table public.analytics_subscriptions, public.analytics_payment_events to authenticated;
grant insert on table public.analytics_subscriptions to authenticated;

create policy analytics_subscriptions_select_own
  on public.analytics_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

create policy analytics_subscriptions_create_free
  on public.analytics_subscriptions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and plan = 'free'
    and status = 'inactive'
    and provider is null
    and provider_customer_id is null
    and provider_bill_id is null
    and current_period_start is null
    and current_period_end is null
  );

create policy analytics_payment_events_select_own
  on public.analytics_payment_events for select to authenticated
  using (user_id = (select auth.uid()));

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

revoke all on function public.analytics_enforce_free_player_limit() from public;
grant execute on function public.analytics_enforce_free_player_limit() to authenticated;

create trigger analytics_players_free_limit
before insert or update of is_saved on public.analytics_players
for each row execute function public.analytics_enforce_free_player_limit();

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

revoke all on function public.analytics_enforce_free_match_format() from public;
grant execute on function public.analytics_enforce_free_match_format() to authenticated;

create trigger analytics_matches_free_format
before insert or update of config on public.analytics_matches
for each row execute function public.analytics_enforce_free_match_format();
