# NTP Analytics privacy operations procedure

Owner: NTP TENNIS ACADEMY SDN. BHD. (Company No. 202401037181)

Privacy contact: ntptennisacademy@gmail.com · +60 11-2392 9564

Effective: 15 October 2026

This is the operating procedure behind the public Privacy Notice. Staff handling requests or incidents must follow it and keep a dated record of each action.

## 1. Data requests and deletion

1. Requests arrive from the Account page or by email with the subject **NTP Analytics privacy request**.
2. Ask the requester to email from the registered account address. If that is impossible, verify identity using information already held; never request an identity card unless genuinely necessary and approved by the privacy owner.
3. Confirm the requested scope:
   - **Access copy:** provide the requester’s personal data from NTP Analytics after verification, in a commonly readable format where practical.
   - **Correction:** correct inaccurate, incomplete, misleading or outdated personal data after verification.
   - **Delete Analytics data:** remove player profiles, matches, notes, non-statutory membership/referral data and Analytics preferences where retention is not required.
   - **Delete account:** remove Analytics data and the sign-in identity after checking legal retention and migration dependencies.
4. Search every `analytics_*` table and the relevant authentication record for an account request. Do not access or delete another person’s data.
5. Remove operational data unless a legal hold or statutory retention duty applies. Paid transaction records and the related legal acceptance may be retained for the required accounting/tax period, with access restricted to authorised staff.
6. Record the request date, verification, scope, tables checked, lawful exceptions, completion date and staff member. Do not place the full exported personal data in ordinary email unless suitably protected.
7. Confirm completion or explain any lawful retention. Respond within the period required by applicable law.

Do not add an automatic `auth.users` deletion button until the planned identity migration is complete and account-deletion dependencies have been retested.

## 2. Retention schedule

| Record | Working retention rule | Disposal |
|---|---|---|
| Player profiles, matches and notes | Until deleted by the account holder, a verified request is completed, or the account is closed; review inactive accounts after 24 months. | Delete from active tables; allow provider backups to expire under the contracted backup schedule. |
| Unpaid/failed/cancelled payment attempts | 12 months after the attempt unless needed for a dispute or fraud investigation. | Delete or anonymise identifiers and checkout URLs. |
| Paid transaction records and matching legal acceptance | 7 years from the end of the relevant accounting/tax year, subject to accountant/legal confirmation. | Secure deletion after the period and any legal hold. |
| Promotion/referral redemption records | Active membership period plus 24 months for abuse/dispute handling, unless linked to a retained financial record. | Delete or anonymise user linkage. |
| Privacy requests and deletion audit | 24 months after closure, unless a complaint or legal matter remains open. | Secure deletion. |
| Security/provider logs | Shortest practical provider setting; review at least annually. | Automatic expiry where available. |

Run a quarterly retention review until deletion is automated. Never restore deleted operational data from backup except for a documented disaster-recovery need; re-delete it after restoration.

## 3. Personal-data breach response

1. **Contain:** revoke exposed secrets/sessions, restrict affected systems and preserve evidence. Do not delete logs needed for investigation.
2. **Escalate immediately:** notify the business owner and nominated privacy/security lead. Start an incident record with detection time, systems, data types and actions.
3. **Assess:** determine whether personal data was actually compromised, the number and type of affected people/records, likely harm, children involved and whether data was encrypted.
4. **Notify:** where the statutory threshold is met, submit the required notification to Malaysia’s Personal Data Protection Commissioner within the prescribed 72 hours and notify affected people as required. Record the Commissioner’s confirmation.
5. **Communicate safely:** give affected people clear facts, likely effects, protective actions and a contact channel. Do not speculate or conceal material facts.
6. **Recover and review:** patch the cause, rotate credentials, validate RLS/access, monitor misuse and document lessons and prevention work.

Official DBN guidance: https://www.pdp.gov.my/ppdpv1/en/akta/personal-data-protection-guidelines-on-data-breach-notification-dbn/

## 4. Children’s data procedure

1. The account holder must be an authorised coach, parent/guardian or other responsible adult when a profile relates to a child.
2. Prefer a first name, initials or alias. Do not collect date of birth, identity/passport number, home address, school timetable, health data, photos or parent details unless a separately approved feature genuinely requires them.
3. Explain the recording purpose to the player in age-appropriate language and obtain parent/guardian authority where required.
4. Keep player records private to the account owner. Do not publish rankings, profiles or match notes without separate authority.
5. Remove inappropriate or excessive notes promptly. Escalate safeguarding concerns through NTP’s safeguarding process—not through ordinary match notes.
6. Honour verified correction/deletion requests while preserving only records that NTP must legally keep.

## 5. Annual review

At least annually and before adding analytics, advertising, AI profiling, photos, health data or new vendors:

- review the public notices and version date;
- review processor contracts, locations and access;
- test data export/deletion and backup restoration;
- run Supabase security advisors and review administrator access;
- check whether data-controller registration or DPO thresholds apply;
- record the review outcome and owner approval.
