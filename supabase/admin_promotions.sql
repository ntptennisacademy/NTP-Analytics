-- Owner settings and promotional memberships for NTP Analytics.
-- Privileged tables are intentionally unavailable to browser roles. All access
-- goes through the analytics-access Edge Function after it verifies the user.

create table public.analytics_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('owner', 'admin')),
  created_at timestamptz not null default now()
);

create table public.analytics_app_settings (
  id text primary key check (id = 'membership'),
  monthly_price_sen integer not null check (monthly_price_sen > 0),
  yearly_price_sen integer not null check (yearly_price_sen > 0),
  currency text not null default 'MYR' check (currency = 'MYR'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.analytics_promo_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  code_hint text not null check (char_length(code_hint) between 3 and 24),
  label text not null default '' check (char_length(label) <= 80),
  duration_days integer not null check (duration_days between 1 and 3650),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  redemption_count integer not null default 0 check (redemption_count >= 0),
  expires_at timestamptz,
  active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.analytics_promo_redemptions (
  promo_id uuid not null references public.analytics_promo_codes(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  granted_until timestamptz not null,
  primary key (promo_id, user_id)
);

create index analytics_promo_codes_created_idx
  on public.analytics_promo_codes (created_at desc);
create index analytics_promo_codes_creator_idx
  on public.analytics_promo_codes (created_by);
create index analytics_promo_redemptions_user_idx
  on public.analytics_promo_redemptions (user_id, redeemed_at desc);
create index analytics_app_settings_updater_idx
  on public.analytics_app_settings (updated_by);

alter table public.analytics_admins enable row level security;
alter table public.analytics_app_settings enable row level security;
alter table public.analytics_promo_codes enable row level security;
alter table public.analytics_promo_redemptions enable row level security;

revoke all on table public.analytics_admins, public.analytics_app_settings,
  public.analytics_promo_codes, public.analytics_promo_redemptions
  from anon, authenticated;
grant all on table public.analytics_admins, public.analytics_app_settings,
  public.analytics_promo_codes, public.analytics_promo_redemptions
  to service_role;

-- Explicit deny policies document the browser boundary and keep access closed
-- even if table privileges are accidentally granted in the future.
create policy analytics_admins_server_only
  on public.analytics_admins for all to anon, authenticated
  using (false) with check (false);
create policy analytics_app_settings_server_only
  on public.analytics_app_settings for all to anon, authenticated
  using (false) with check (false);
create policy analytics_promo_codes_server_only
  on public.analytics_promo_codes for all to anon, authenticated
  using (false) with check (false);
create policy analytics_promo_redemptions_server_only
  on public.analytics_promo_redemptions for all to anon, authenticated
  using (false) with check (false);

insert into public.analytics_app_settings (
  id, monthly_price_sen, yearly_price_sen, currency
) values ('membership', 1000, 9900, 'MYR');

-- Bootstrap the existing NTP owner account. Additional admins must be added by
-- an owner through a future audited admin-management flow, not from the client.
insert into public.analytics_admins (user_id, role)
values ('874ebb7e-1af3-49d4-8700-c2aee4d96a64', 'owner');

alter table public.analytics_subscriptions
  drop constraint analytics_subscriptions_provider_check;
alter table public.analytics_subscriptions
  add constraint analytics_subscriptions_provider_check
  check (provider is null or provider in ('billplz', 'billplz_demo', 'promotion'));

create or replace function public.analytics_redeem_promo(
  p_user_id uuid,
  p_code_hash text
)
returns table (
  plan text,
  status text,
  provider text,
  current_period_end timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  promo public.analytics_promo_codes%rowtype;
  existing public.analytics_subscriptions%rowtype;
  membership_start timestamptz;
  membership_end timestamptz;
  next_provider text;
  next_bill_id text;
begin
  select * into promo
  from public.analytics_promo_codes
  where code_hash = p_code_hash
  for update;

  if promo.id is null
    or not promo.active
    or (promo.expires_at is not null and promo.expires_at <= now())
    or (promo.max_redemptions is not null and promo.redemption_count >= promo.max_redemptions)
  then
    raise exception 'This promotion code is invalid, expired, or fully redeemed.';
  end if;

  if exists (
    select 1 from public.analytics_promo_redemptions
    where promo_id = promo.id and user_id = p_user_id
  ) then
    raise exception 'This account has already redeemed this promotion code.';
  end if;

  select * into existing
  from public.analytics_subscriptions
  where user_id = p_user_id
  for update;

  membership_start := greatest(now(), coalesce(existing.current_period_end, now()));
  membership_end := membership_start + make_interval(days => promo.duration_days);

  if existing.user_id is not null
    and existing.plan = 'member'
    and existing.status = 'active'
    and (existing.current_period_end is null or existing.current_period_end > now())
  then
    next_provider := existing.provider;
    next_bill_id := existing.provider_bill_id;
  else
    next_provider := 'promotion';
    next_bill_id := null;
  end if;

  insert into public.analytics_promo_redemptions (
    promo_id, user_id, granted_until
  ) values (promo.id, p_user_id, membership_end);

  update public.analytics_promo_codes
  set redemption_count = redemption_count + 1
  where id = promo.id;

  insert into public.analytics_subscriptions (
    user_id, plan, status, provider, provider_bill_id,
    current_period_start, current_period_end, updated_at
  ) values (
    p_user_id, 'member', 'active', next_provider, next_bill_id,
    now(), membership_end, now()
  )
  on conflict (user_id) do update set
    plan = 'member',
    status = 'active',
    provider = excluded.provider,
    provider_bill_id = excluded.provider_bill_id,
    current_period_start = case
      when public.analytics_subscriptions.current_period_end is null
        or public.analytics_subscriptions.current_period_end <= now()
      then now()
      else public.analytics_subscriptions.current_period_start
    end,
    current_period_end = excluded.current_period_end,
    updated_at = now();

  return query
  select subscription.plan, subscription.status, subscription.provider,
    subscription.current_period_end
  from public.analytics_subscriptions subscription
  where subscription.user_id = p_user_id;
end;
$$;

revoke all on function public.analytics_redeem_promo(uuid, text) from public, anon, authenticated;
grant execute on function public.analytics_redeem_promo(uuid, text) to service_role;
