-- Records the exact legal-document versions accepted before a membership
-- checkout. Browser roles have no direct access; billplz-membership writes
-- through the service role after authenticating the caller.

create table public.analytics_legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null check (char_length(terms_version) between 1 and 40),
  privacy_version text not null check (char_length(privacy_version) between 1 and 40),
  context text not null check (context in ('membership_checkout')),
  accepted_at timestamptz not null default now()
);

create index analytics_legal_acceptances_user_date_idx
  on public.analytics_legal_acceptances (user_id, accepted_at desc);

alter table public.analytics_legal_acceptances enable row level security;

revoke all on table public.analytics_legal_acceptances from public, anon, authenticated;
grant all on table public.analytics_legal_acceptances to service_role;

create policy analytics_legal_acceptances_server_only
  on public.analytics_legal_acceptances for all to anon, authenticated
  using (false) with check (false);
