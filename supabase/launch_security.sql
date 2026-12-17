-- NTP Analytics pre-launch security controls.
-- Server-only rate limiting and audit records remain inaccessible to browsers.

create table if not exists public.analytics_rate_limits (
  id uuid primary key default gen_random_uuid(),
  actor_hash text not null check (char_length(actor_hash) between 16 and 200),
  action text not null check (action ~ '^[a-z0-9_.:-]{1,80}$'),
  occurred_at timestamptz not null default now()
);

create index if not exists analytics_rate_limits_lookup_idx
  on public.analytics_rate_limits (actor_hash, action, occurred_at desc);
create index if not exists analytics_rate_limits_occurred_idx
  on public.analytics_rate_limits (occurred_at);

alter table public.analytics_rate_limits enable row level security;
revoke all on table public.analytics_rate_limits from public, anon, authenticated, service_role;
grant select, insert, delete on table public.analytics_rate_limits to service_role;

drop policy if exists analytics_rate_limits_no_client_access
  on public.analytics_rate_limits;
create policy analytics_rate_limits_no_client_access
  on public.analytics_rate_limits for all to anon, authenticated
  using (false) with check (false);

create or replace function public.analytics_consume_rate_limit(
  p_actor_hash text,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  request_count integer;
begin
  if char_length(p_actor_hash) not between 16 and 200
    or p_action !~ '^[a-z0-9_.:-]{1,80}$'
    or p_limit not between 1 and 10000
    or p_window_seconds not between 1 and 86400 then
    raise exception 'Invalid rate-limit parameters.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_actor_hash || ':' || p_action, 947221)
  );

  delete from public.analytics_rate_limits
  where occurred_at < now() - interval '1 day';

  select count(*) into request_count
  from public.analytics_rate_limits
  where actor_hash = p_actor_hash
    and action = p_action
    and occurred_at > now() - pg_catalog.make_interval(secs => p_window_seconds);

  if request_count >= p_limit then
    return false;
  end if;

  insert into public.analytics_rate_limits (actor_hash, action)
  values (p_actor_hash, p_action);
  return true;
end;
$$;

revoke all on function public.analytics_consume_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.analytics_consume_rate_limit(text, text, integer, integer)
  to service_role;

create table if not exists public.analytics_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action ~ '^[a-z0-9_.:-]{1,80}$'),
  target_type text check (target_type is null or target_type ~ '^[a-z0-9_.:-]{1,80}$'),
  target_id text check (target_id is null or char_length(target_id) <= 200),
  outcome text not null default 'success' check (outcome in ('success', 'denied', 'failed')),
  request_id uuid not null,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 8192),
  created_at timestamptz not null default now()
);

create index if not exists analytics_audit_log_created_idx
  on public.analytics_audit_log (created_at desc);
create index if not exists analytics_audit_log_actor_idx
  on public.analytics_audit_log (actor_user_id, created_at desc);
create unique index if not exists analytics_audit_log_request_action_idx
  on public.analytics_audit_log (request_id, action);

alter table public.analytics_audit_log enable row level security;
revoke all on table public.analytics_audit_log from public, anon, authenticated, service_role;
grant select, insert on table public.analytics_audit_log to service_role;

drop policy if exists analytics_audit_log_no_client_access
  on public.analytics_audit_log;
create policy analytics_audit_log_no_client_access
  on public.analytics_audit_log for all to anon, authenticated
  using (false) with check (false);

-- Constrain browser-writable data so oversized or malformed payloads cannot be
-- used to exhaust database/storage resources. Existing production data was
-- checked before these constraints were added.
alter table public.analytics_players
  add constraint analytics_players_id_length
    check (char_length(id) between 1 and 100),
  add constraint analytics_players_team_length
    check (char_length(team) <= 200),
  add constraint analytics_players_utr_range
    check (utr_rating between 0 and 30);

alter table public.analytics_matches
  add constraint analytics_matches_id_length
    check (char_length(id) between 1 and 100),
  add constraint analytics_matches_final_score_length
    check (char_length(final_score) <= 500),
  add constraint analytics_matches_notes_length
    check (char_length(notes) <= 10000),
  add constraint analytics_matches_config_size
    check (octet_length(config::text) <= 65536),
  add constraint analytics_matches_points_size
    check (octet_length(points::text) <= 5242880);

alter table public.analytics_payment_events
  add constraint analytics_payment_events_bill_id_length
    check (char_length(provider_bill_id) between 1 and 200),
  add constraint analytics_payment_events_checkout_url_length
    check (checkout_url is null or char_length(checkout_url) <= 2000),
  add constraint analytics_payment_events_metadata_size
    check (octet_length(metadata::text) <= 65536);

alter table public.analytics_subscriptions
  add constraint analytics_subscriptions_customer_id_length
    check (provider_customer_id is null or char_length(provider_customer_id) <= 200),
  add constraint analytics_subscriptions_bill_id_length
    check (provider_bill_id is null or char_length(provider_bill_id) <= 200);

alter table public.analytics_app_settings
  add constraint analytics_app_settings_monthly_max
    check (monthly_price_sen <= 1000000),
  add constraint analytics_app_settings_yearly_max
    check (yearly_price_sen <= 10000000);

alter table public.analytics_sso_redemptions
  drop constraint if exists analytics_sso_redemptions_code_hash_check,
  add constraint analytics_sso_redemptions_code_hash_check
    check (code_hash ~ '^[0-9a-f]{64}$');
