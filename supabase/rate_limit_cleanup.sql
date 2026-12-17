-- Keep the server-only rate-limit table bounded even when attackers rotate IPs.
create index if not exists analytics_rate_limits_occurred_idx
  on public.analytics_rate_limits (occurred_at);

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
