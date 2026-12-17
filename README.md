# NTP Analytics

The app uses Supabase authentication and dedicated `analytics_players` and
`analytics_matches` tables. Match and player records are stored in Supabase,
not browser local storage.

## Run locally

Use Node 22.12 or newer. Install locked dependencies with `npm ci`, then run
`npm run dev`. Set these Vite variables in `.env` (see `.env.example`):

```text
VITE_SUPABASE_URL=https://ewabacqaduddpnvospzd.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<the project's publishable key>
```

Never put a Supabase secret or service-role key in a `VITE_` variable. Vite embeds
those values in browser code.

## Accounts and access

Users can sign in or create an NTP Analytics account without an approval step.
Database policies limit each signed-in user to their own player and match rows.

### Arriving from the NTP Superapp

Coaches and directors who tap the **Analytics** tile in the NTP Superapp land
here already signed in and never see the form. The superapp asks its own
`drills-sso` edge function for a short-lived, HMAC-signed code and sends them on
as `?sso=<code>`. `ssoHandoff.ts` posts that code to the `sso-redeem` edge
function, which checks the signature and returns a one-time token we
exchange for a session. The code is stripped from the address bar as the page
loads and expires after 60 seconds, and no password crosses between the apps.

The Analytics account is matched by email and created on first arrival.
Analytics needs no extra configuration for this; the superapp needs `VITE_ANALYTICS_URL` set to
this app's deployed URL. When a hand-off fails — an expired code, a role the
superapp will not hand over — the coach lands on the sign-in form with the
reason shown rather than at a dead end.

### Forgotten passwords

An account created by the hand-off has a random password that nobody — not the
coach, not the academy — ever sees, because they were never meant to type one.
So **Forgot password?** on the sign-in form is the only route in for a coach who
opens Analytics directly rather than through the superapp tile, and the sign-up
form points them at it when it detects an existing account.

The link emailed by Supabase returns to the site with a `type=recovery`
fragment. `passwordReset.ts` reads that marker **at module load**, because
supabase-js consumes the fragment during start-up — and signs the user in while
doing so, which would otherwise carry them straight past the form into the app.
`App.tsx` also listens for the `PASSWORD_RECOVERY` event as a second signal.

Two Supabase project settings this depends on:

- every deployed origin must be in the Auth **redirect allowlist**, or the
  emailed link lands at the site root with no token;
- a real **SMTP provider** must be configured. Supabase's built-in sender is
  rate limited to a handful of messages an hour and on many projects only
  delivers to the project team's own addresses.

When Supabase identifies an existing email during signup, Analytics directs the
user to sign in. Supabase can deliberately obscure whether an email is already
registered, so some cases instead receive a generic email-confirmation message
that also points existing users to sign in. Do not use a service-role key in the
browser to look up accounts.

If email confirmation is enabled, add each local and deployed site URL to the
Supabase Auth redirect allowlist. Configure an email provider that can deliver
confirmation messages to your intended users. These Auth settings apply project-wide.

The original database setup is in `supabase/schema.sql`. The follow-up
`supabase/allow_signed_in_analytics.sql` removes the original approval policy
and leaves the now-unused membership table intact. Both migrations have already
been applied to the live project; run them in that order in a new project.

## Import data from the old app

On the Matches screen, **Import browser data** imports legacy records found on the
current website origin. **Import JSON backup** accepts a downloaded backup and
keeps existing database records when IDs match. The old browser data is not
deleted automatically.

Browser local storage is tied to the website origin. Vercel cannot read storage
left at `ntp-analytics.netlify.app`. To migrate existing users without manually
extracting JSON, publish this new build at the **same Netlify URL first**, have
each coach sign in and import browser data, then switch the site to Vercel. Do
not remove the old site until those imports are confirmed. If a user already has
a JSON backup, they can import it from Vercel instead.

## Cloudflare Pages (recommended) or Vercel

Import the repository as a React/Vite project. For Cloudflare Pages use build
command `npm run build`, output directory `dist`, and Node `22.23.2` (also pinned
in `.node-version`). Set `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` for production and preview builds. The same build
settings work on Vercel. No hosting-provider server function or server-side
secret is needed; privileged operations stay in Supabase Edge Functions.

Cloudflare Pages automatically treats this build as a single-page application.
`public/_headers` adds the production CSP, anti-clickjacking, referrer and browser
permissions policies. Tailwind and Font Awesome are bundled locally so the app
does not execute third-party CDN code at runtime.

After changing the public origin, update both the Supabase Auth Site URL/redirect
allowlist and the `ANALYTICS_APP_URL` Edge Function secret. The latter controls
the Billplz return URL and the allowed browser origin for SSO redemption.

When Analytics later moves to its own Supabase project, migrate only the
`analytics_*` tables and relevant Auth users. Project Auth identities, tokens,
and configuration do not move simply by changing the project URL.

## Membership and Billplz

The checkout supports explicit `demo`, `sandbox`, and `production` modes. If
`BILLPLZ_MODE` is absent or invalid, checkout fails closed instead of silently
granting demo membership.

The free/member rules are:

| Feature | Free | Member |
| --- | --- | --- |
| Saved player profiles | 1 | Unlimited |
| New match format | 1 set | All formats |
| Match recording and statistics | Included | Included |
| PDF/DOC match export | Locked | Included |

`supabase/membership_demo.sql` creates owner-readable subscription/payment tables
and database triggers for the player and match-format limits. The
`billplz-membership` Edge Function owns all membership writes; the browser cannot
mark itself as paid. `billplz-webhook` is prepared for the live callback and
verifies Billplz's HMAC-SHA256 X Signature before granting access.

`supabase/security_hardening.sql` backfills and automatically creates free
subscription rows, treats a missing membership as free, serializes the one-player
limit, and stores one-time hashes for Superapp SSO handoffs. Enable Supabase Auth's
leaked-password protection in **Authentication > Sign In / Providers >
Email > Password security**. This remains a required manual launch setting if
the project's plan supports it.

`supabase/launch_security.sql` adds server-only rate-limit and append-only audit
tables plus database payload constraints. `supabase/rate_limit_cleanup.sql` is
the live follow-up migration that bounds retained rate-limit events. The Edge
Functions use these controls for checkout, referral/promotion, admin, SSO and
webhook requests. Run `npm run security:check` before release; CI runs the same
tracked-secret and dependency checks on every push and pull request.

Deploy the updated frontend and `billplz-membership` function together. The
function requires the current Terms/Privacy acceptance fields sent by the new
membership screen, so deploying it before the frontend would temporarily block
checkout for users on the old bundle.

To connect a Billplz Sandbox account later, configure these as **Supabase Edge
Function secrets**, never as `VITE_` values:

```text
BILLPLZ_MODE=sandbox
BILLPLZ_SECRET_KEY=<sandbox secret key>
BILLPLZ_COLLECTION_ID=<sandbox collection id>
BILLPLZ_X_SIGNATURE_KEY=<sandbox X Signature key>
ANALYTICS_APP_URL=<deployed Analytics origin>
```

Then deploy both Edge Functions. Keep JWT verification enabled for
`billplz-membership`; the public `billplz-webhook` must have platform JWT
verification disabled because Billplz cannot send a Supabase user token. Its
code performs the required X Signature verification instead. Production uses
the same setup with `BILLPLZ_MODE=production` and production credentials.
