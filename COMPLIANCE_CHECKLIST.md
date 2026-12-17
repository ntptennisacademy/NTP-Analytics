# NTP Analytics compliance and release checklist

Reviewed: 15 October 2026

This is a technical compliance review, not legal advice or a certification. Malaysian counsel should review the final business disclosures, consumer terms and privacy notice before paid public launch.

## Requested checks

| # | Area | Current result | Remaining action |
|---|---|---|---|
| 1 | Privacy policy | Added as `public/privacy.html`, tailored to the actual app, with English and Bahasa Malaysia content. | Insert the confirmed company registration number, address, email and telephone; obtain legal review. |
| 2 | Terms and conditions | Added as `public/terms.html`; purchase flow now records an explicit checkbox action before checkout. | Owner must approve a definite refund/cancellation policy and company details. |
| 3 | Cookie policy | Added as `public/cookies.html`; accurately describes browser storage, service-worker cache and external Billplz checkout. | Update and add consent controls before introducing any non-essential tracker or embed. |
| 4 | Data minimisation | Required data is account, player, match and membership data. Team, UTR, notes, description, round, city, state and weather are optional; UI now says so and warns against unnecessary child/full-name data. | Adopt and document a retention schedule. Do not add DOB, ID numbers, health data or home addresses without a new necessity and privacy assessment. |
| 5 | Analytics tracking | None found: no GA, gtag, pixels, Mixpanel, PostHog, Clarity or similar code. | If analytics is later added, complete a privacy impact review and consent analysis first. |
| 6 | Third-party embeds | None found. The Content Security Policy blocks frames and external scripts. Billplz is an outbound hosted checkout, not an embed. | Reassess policy/CSP before adding videos, maps, chat widgets or social embeds. |
| 7 | Accessibility | Skip link, focus indicator, reduced motion, semantic controls, current-page state, labelled dialogs and public accessibility statement added. | Run independent WCAG 2.2 AA testing with NVDA/Chrome, VoiceOver/Safari, keyboard-only and 200–400% zoom. |
| 8 | Alt text | NTP logo has meaningful alt text. Decorative icons are hidden where appropriate. CSS-mask racket is decorative beside visible “Matches” text. | Recheck whenever new images/charts are added. |
| 9 | Keyboard forms | Pointer-only match/player cards, singles scoring and rally counter were converted to buttons. Inputs have labels/names; Escape closes major match overlays. | Full regression testing with keyboard and screen readers remains necessary. |
| 10 | Visible button text | Primary actions and navigation have visible text; formerly icon-only Add, Notes, Undo and More controls now include text. | Keep accessible names identical to visible labels in future changes. |
| 11 | Fake comments | No testimonial, review or fake user-comment section exists. | Do not add invented endorsements or ratings. |
| 12 | Fake marketing | Removed the subjective “high-fidelity” manifest claim. Price saving is calculated from configured prices; “Best value” refers only to that calculation. | Substantiate every future performance, usage, security or customer-count claim. |
| 13 | Company details | Name, Company No. 202401037181, email and telephone are published. | **Launch blocker:** supply the actual registered/business address. |
| 14 | Image copyright | Runtime racket icon is now original; Font Awesome licence was checked; asset register added. | **Launch blocker:** retain written proof that NTP owns or is licensed to use `Logo.png` and derived icons. |
| 15 | Local regulation | Review considered Malaysia PDPA 2010 as amended, official 2025 privacy/breach/DPO guidance, consumer protection/e-commerce disclosures and WCAG 2.2 as the accessibility target. | Malaysian lawyer/accountant should confirm controller registration class, refund wording, tax-record retention and all sales disclosures. |
| 16 | Other risks | See below. | Assign an owner and due date to each item. |

## Data and vendor map

- **Supabase:** email authentication, session identifiers, player/match records, membership, promotions/referrals and payment-status records. The current database region is Seoul, South Korea.
- **Cloudflare Pages:** web hosting, content delivery and security logs on a global network.
- **Billplz:** hosted payment page and payment status/reference. NTP Analytics does not receive full card or bank credentials.
- **Device:** Supabase session storage, PWA install preferences, one-session prompt suppression and public app-file cache.
- **Identity:** NTP Analytics currently relies on Supabase Auth. Keep access scoped and complete the planned backend separation before changing account-deletion behaviour.

## High-priority open risks

1. **Missing business address.** Registration number, email and telephone are now published, but the actual registered/business address is still required.
2. **Refund/cancellation operation.** The Terms now state that plans are prepaid and non-renewing, change-of-mind refunds are generally unavailable after activation, and duplicate/incorrect/non-activated payments or statutory cases will be remedied. Staff still need a documented Billplz refund-handling process.
3. **Children's data.** Coaches may enter data about minors. Obtain parent/guardian authority, minimise names, train staff, restrict access and establish deletion/retention rules.
4. **Account deletion and data access.** The Account page now starts a verified email request and `PRIVACY_OPERATIONS.md` defines the workflow. Automation is intentionally deferred until the planned identity migration is complete and deletion dependencies are retested.
5. **Cross-border processing.** Review and document lawful transfer safeguards, processor contracts and locations for Supabase and Cloudflare.
6. **Breach response.** Prepare an incident register, severity assessment, escalation contacts, evidence preservation and statutory notification workflow.
7. **Supabase password protection.** The live Supabase security advisor reports that leaked-password protection is disabled. Enable it in Auth settings if available on the project plan: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection
8. **Shared-project blast radius.** NTP Analytics is temporarily hosted in shared backend infrastructure. A configuration, secret or admin error may have a wider impact until separation is complete. Maintain separate tables/RLS/functions, least-privilege secrets, tested backups and a documented separation plan.
9. **Retention and backups.** Define how long inactive accounts, match notes, payment records, security logs and backups are kept, who deletes them and how legal holds work.
10. **Consent/version evidence.** The purchase endpoint now requires the current versions and records the signed-in user, document versions, context and server timestamp in `analytics_legal_acceptances`. Keep versions synchronised whenever documents change.
11. **Operational privacy requests.** The official mailbox and workflow are now published. NTP still needs to assign a named internal owner and train anyone with database/admin access.
12. **DPO/registration thresholds.** Re-check whether NTP falls within a registrable class and whether its scale or monitoring triggers DPO appointment/notification requirements. Do not assume a small current user base permanently exempts the business.
13. **Security assurance.** Continue dependency updates, secret rotation, RLS/advisor checks, restore tests and access reviews. Policies must reflect actual controls, not aspirations.

## Primary references

- Malaysia Personal Data Protection Commissioner, [Guidance on the Preparation of Personal Data Protection Notices](https://www.pdp.gov.my/ppdpv1/en/akta/guidance-on-the-preparation-of-personal-data-protection-notices/)
- Malaysia Personal Data Protection Commissioner, [Quick Guide to Privacy Notice](https://www.pdp.gov.my/ppdpv1/wp-content/uploads/2025/01/A-Quick-Guide-to-PRIVACY-NOTICE.pdf)
- Malaysia Personal Data Protection Commissioner, [official FAQ, including DPO guidance](https://www.pdp.gov.my/ppdpv1/en/faq/)
- Malaysia Personal Data Protection Commissioner, [Data Breach Notification guidance](https://www.pdp.gov.my/ppdpv1/en/akta/personal-data-protection-guidelines-on-data-breach-notification-dbn/)
- KPDN, [Consumer Protection (Electronic Trade Transactions) Regulations 2024 repository entry](https://repositori.kpdn.gov.my/handle/123456789/7/simple-search?filter_value_3=Akta+Perlindungan+Pengguna)
- W3C, [Web Content Accessibility Guidelines 2.2](https://www.w3.org/TR/WCAG22/)
