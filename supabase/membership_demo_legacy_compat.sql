-- Keep the still-deployed pre-membership frontend working during rollout.
-- Limits begin after a user first opens a membership-aware build, which creates
-- their own immutable Free subscription row. The browser cannot upgrade it.

grant insert on table public.analytics_subscriptions to authenticated;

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

create or replace function public.analytics_enforce_free_player_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  subscription_configured boolean;
  member_active boolean;
  saved_player_count integer;
begin
  if new.owner_id <> (select auth.uid()) then
    raise exception 'Players can only be created for the signed-in account.';
  end if;

  select exists (
    select 1 from public.analytics_subscriptions subscription
    where subscription.user_id = new.owner_id
  ) into subscription_configured;
  if not subscription_configured then return new; end if;

  if new.is_saved and (tg_op = 'INSERT' or not old.is_saved) then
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

create or replace function public.analytics_enforce_free_match_format()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  subscription_configured boolean;
  member_active boolean;
  format_changed boolean;
begin
  if new.owner_id <> (select auth.uid()) then
    raise exception 'Matches can only be created for the signed-in account.';
  end if;

  select exists (
    select 1 from public.analytics_subscriptions subscription
    where subscription.user_id = new.owner_id
  ) into subscription_configured;
  if not subscription_configured then return new; end if;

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
