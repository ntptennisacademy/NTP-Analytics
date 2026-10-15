-- NTP Analytics referral rewards. Referral codes are intentionally shareable,
-- while all writes remain server-only through the analytics-access function.

create table public.analytics_referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{7}$'),
  created_at timestamptz not null default now()
);

create table public.analytics_referral_redemptions (
  referee_user_id uuid primary key references auth.users(id) on delete cascade,
  referrer_user_id uuid not null references auth.users(id) on delete restrict,
  code text not null references public.analytics_referral_codes(code) on delete restrict,
  referee_granted_until timestamptz not null,
  referrer_granted_until timestamptz not null,
  redeemed_at timestamptz not null default now(),
  check (referee_user_id <> referrer_user_id)
);

create index analytics_referral_redemptions_referrer_idx
  on public.analytics_referral_redemptions (referrer_user_id, redeemed_at desc);
create index analytics_referral_redemptions_code_idx
  on public.analytics_referral_redemptions (code);

alter table public.analytics_referral_codes enable row level security;
alter table public.analytics_referral_redemptions enable row level security;

revoke all on table public.analytics_referral_codes,
  public.analytics_referral_redemptions from anon, authenticated;
grant all on table public.analytics_referral_codes,
  public.analytics_referral_redemptions to service_role;

create policy analytics_referral_codes_server_only
  on public.analytics_referral_codes for all to anon, authenticated
  using (false) with check (false);
create policy analytics_referral_redemptions_server_only
  on public.analytics_referral_redemptions for all to anon, authenticated
  using (false) with check (false);

alter table public.analytics_subscriptions
  drop constraint analytics_subscriptions_provider_check;
alter table public.analytics_subscriptions
  add constraint analytics_subscriptions_provider_check
  check (provider is null or provider in ('billplz', 'billplz_demo', 'promotion', 'referral'));

create or replace function public.analytics_redeem_referral(
  p_referee_user_id uuid,
  p_code text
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
  referral public.analytics_referral_codes%rowtype;
  referee_subscription public.analytics_subscriptions%rowtype;
  referrer_subscription public.analytics_subscriptions%rowtype;
  referee_end timestamptz;
  referrer_end timestamptz;
  referee_provider text;
  referrer_provider text;
begin
  select * into referral
  from public.analytics_referral_codes
  where code = p_code
  for update;

  if referral.user_id is null then
    raise exception 'This referral code is invalid.';
  end if;
  if referral.user_id = p_referee_user_id then
    raise exception 'You cannot redeem your own referral code.';
  end if;
  if exists (
    select 1 from public.analytics_referral_redemptions
    where referee_user_id = p_referee_user_id
  ) then
    raise exception 'This account has already used a referral code.';
  end if;
  if exists (
    select 1 from public.analytics_referral_redemptions
    where referee_user_id = referral.user_id
      and referrer_user_id = p_referee_user_id
  ) then
    raise exception 'Referral exchanges between the same two accounts are not allowed.';
  end if;

  select * into referee_subscription
  from public.analytics_subscriptions
  where user_id = p_referee_user_id
  for update;
  select * into referrer_subscription
  from public.analytics_subscriptions
  where user_id = referral.user_id
  for update;

  referee_end := greatest(now(), coalesce(referee_subscription.current_period_end, now()))
    + interval '7 days';
  referrer_end := greatest(now(), coalesce(referrer_subscription.current_period_end, now()))
    + interval '7 days';

  referee_provider := case
    when referee_subscription.plan = 'member'
      and referee_subscription.status = 'active'
      and (referee_subscription.current_period_end is null
        or referee_subscription.current_period_end > now())
    then referee_subscription.provider
    else 'referral'
  end;
  referrer_provider := case
    when referrer_subscription.plan = 'member'
      and referrer_subscription.status = 'active'
      and (referrer_subscription.current_period_end is null
        or referrer_subscription.current_period_end > now())
    then referrer_subscription.provider
    else 'referral'
  end;

  insert into public.analytics_referral_redemptions (
    referee_user_id, referrer_user_id, code,
    referee_granted_until, referrer_granted_until
  ) values (
    p_referee_user_id, referral.user_id, referral.code,
    referee_end, referrer_end
  );

  insert into public.analytics_subscriptions (
    user_id, plan, status, provider, provider_bill_id,
    current_period_start, current_period_end, updated_at
  ) values (
    p_referee_user_id, 'member', 'active', referee_provider,
    case when referee_provider = 'referral' then null else referee_subscription.provider_bill_id end,
    now(), referee_end, now()
  ) on conflict (user_id) do update set
    plan = 'member', status = 'active', provider = excluded.provider,
    provider_bill_id = excluded.provider_bill_id,
    current_period_start = case
      when public.analytics_subscriptions.current_period_end is null
        or public.analytics_subscriptions.current_period_end <= now()
      then now() else public.analytics_subscriptions.current_period_start end,
    current_period_end = excluded.current_period_end, updated_at = now();

  insert into public.analytics_subscriptions (
    user_id, plan, status, provider, provider_bill_id,
    current_period_start, current_period_end, updated_at
  ) values (
    referral.user_id, 'member', 'active', referrer_provider,
    case when referrer_provider = 'referral' then null else referrer_subscription.provider_bill_id end,
    now(), referrer_end, now()
  ) on conflict (user_id) do update set
    plan = 'member', status = 'active', provider = excluded.provider,
    provider_bill_id = excluded.provider_bill_id,
    current_period_start = case
      when public.analytics_subscriptions.current_period_end is null
        or public.analytics_subscriptions.current_period_end <= now()
      then now() else public.analytics_subscriptions.current_period_start end,
    current_period_end = excluded.current_period_end, updated_at = now();

  return query
  select subscription.plan, subscription.status, subscription.provider,
    subscription.current_period_end
  from public.analytics_subscriptions subscription
  where subscription.user_id = p_referee_user_id;
end;
$$;

revoke all on function public.analytics_redeem_referral(uuid, text)
  from public, anon, authenticated;
grant execute on function public.analytics_redeem_referral(uuid, text)
  to service_role;
