# HairDrama UAT Test Plan

**Status:** Source-reviewed draft; confirm deployed UAT build and execute the listed cases before UAT sign-off  
**Environment:** UAT only — record URL and build/release id at start of run  
**Audience:** Business testers, Super Admins, UAT coordinator, app support

## 1. Purpose

Confirm that in UAT:

- Existing Procure users can sign in with Microsoft Entra.
- People authenticated in Entra but missing from Procure get an access request, not automatic access.
- A Super Admin can review requests under Users → Access Requests (Approve or Block).
- Password, magic-link, and Vendor OTP still work where enabled.
- Role boundaries hold for the workflows in this cycle.

UAT acceptance does not by itself authorize production cutover or removal of other login methods.

## 2. Scope

### In scope

- UAT app load and API connectivity (`/healthz` where authorized).
- Entra sign-in for a user who already has an active Procure account (lookup by case-insensitive email using Entra `mail`, falling back to `userPrincipalName`).
- Access-request path when Entra succeeds but no matching Procure user exists.
- Super Admin list / Approve (with selected role) / Block on Access Requests. The review API checks the separate `is_super_admin` flag; being Admin or Dev by role alone is insufficient.
- No protected access while pending or after Block.
- Regression of password, magic-link, and Vendor OTP if enabled in this build.
- Role checks and business workflows owned by participating teams.
- General service coverage: testers go through each Procure service available to their assigned role and confirm it works as expected; record any failures in the execution log.

### Out of scope

- Production data or production config changes.
- Entra tenant changes unless separately approved.
- Treating Entra authentication as automatic Procure authorization.
- Dropping password / magic-link / Vendor OTP based on UAT alone.

## 3. How the feature works (for testers)

| Step | What happens |
|---|---|
| Sign in | On `/auth/login`, choose **Sign in with Microsoft**. |
| Known active user | Entra `mail`, falling back to `userPrincipalName`, is matched case-insensitively to a Procure user email. An active match signs in with that user's role. Vendor role ID 6 is refused Microsoft sign-in and continues to use `/auth/vendor`. |
| Unknown user | No Procure user matches the email → app creates or reuses an `access_requests` row keyed by Entra tenant ID + object ID. It stores email/name and remains at its current status. No Procure JWT is issued. A new/pending request shows: *"Your access request has been sent for review. Please try again later."* |
| Super Admin review | `/users` → **Access Requests**. Filters: All / Pending / Approved / Blocked. |
| Approve | Super Admin picks a role other than Vendor ID 6 → matching email user is activated/updated or created as **active** with that role; request → **approved**; an approval email is attempted. A failed email send is logged and does not roll back approval. |
| Block | Pending request → **blocked**. Blocking itself does not create a Procure user. |
| Repeat sign-in (same Entra identity) | Request is reused by tenant ID + object ID; email/name may update. Status is not reset to pending. A blocked request returns a distinct blocked status and should show a blocked-access message, without creating a session. |

**Super Admin** = `is_super_admin` boolean on the user (independent of role ID). The Access Requests tab is only rendered for this flag, and backend list/approve/block routes also enforce it. A hidden tab alone is not proof of API protection; test direct API denial for a non-Super Admin.

**Identity match:** Procure user lookup uses lowercased email from Entra/Graph. Access requests also store Entra tenant + object id for uniqueness.

## 4. Test identities

Coordinator supplies named UAT accounts:

| Identity | Setup | Used for |
|---|---|---|
| Existing app user | Entra enabled; active Procure user; known role | UAT-ENTRA-01 |
| Entra-only user | Entra enabled; no Procure user before test | UAT-ENTRA-02 / 03 / 06 |
| Super Admin | Active Procure user with `is_super_admin = true` | Approve / Block |
| Second Entra-only user | Separate identity for pending or Block cases | UAT-ENTRA-04 / 05 |
| Fallback users | Password / magic-link / Vendor OTP as enabled | UAT-AUTH-* |

Reset or isolate request/user state between runs. Do not use real employee data unless approved for UAT.

## 5. Entry criteria

- UAT URL, build id, test window, and support contact recorded.
- Frontend points at UAT API (not local/prod).
- `GET /healthz` returns healthy if used in this run.
- Entra app registration and redirect URI match UAT.
- Test identities ready; Entra-only users confirmed absent from Procure users before their cases.
- Super Admin can open `/users` → Access Requests.
- Email/OTP channels for UAT are safe to use.
- Testers briefed on evidence and severity.

## 6. Execution and evidence

Run cases in `UAT-Test-Scripts.md`, including the general service coverage case. Log each result in `UAT-Execution-Log.csv` (or the team tracker): Pass / Fail / Blocked / Not Run, plus tester, timestamp (with timezone), environment URL, build/commit, masked identity, precondition status, actual result, notes, evidence, and defect ID.

Screenshots for meaningful outcomes only. Redact unnecessary PII. Never capture passwords, OTPs, tokens, cookies, or auth headers.

## 7. Defects

For each Fail: case id, step, expected vs actual, timestamp, build, masked identity, how to reproduce, sanitized evidence. Security or cross-user data exposure → escalate immediately to UAT lead and app owner. No ad-hoc privilege or data fixes outside the agreed UAT procedure.

## 8. Exit criteria

- All Must auth and access-request cases have a recorded outcome.
- No open critical/high issues on auth, authorization, or data integrity.
- Fails have owner + disposition (fix/retest, accepted limitation, or deferred with named approval).
- Enabled fallback login methods regression-complete.
- Business owners sign off their workflows; UAT lead records the recommendation.
- Go-live remains a separate change process.

## 9. UAT verification gate

The current source now has a distinct `access_request_blocked` callback outcome for a blocked access request. UAT-ENTRA-05 must verify the deployed build shows the blocked message, retains the blocked request status, creates no new request, and issues no Procure session. If the deployed build still shows the pending-review message, record a failure and confirm the deployed commit before sign-off.

Role IDs and names are intentionally not duplicated here because the application role catalog is loaded dynamically. Use the role name shown by the tested UAT build and record the assigned role; the backend specifically rejects Vendor role ID 6 for Entra approval. Super Admin remains a separate boolean flag.

## 10. Repository evidence reviewed

- Entra login entry point: `client/components/login-form.tsx`.
- Callback status messages and post-login routing: `client/app/auth/microsoft/callback/page.tsx`.
- Users / Vendors / Access Requests tabs and reviewer actions: `client/components/users-page.tsx`.
- Access-request API calls: `client/middleware/services/UsersService.ts`.
- Entra callback, account lookup, request creation/reuse, and review endpoints: `server/core/apis/user/user.py`.
- Request identity keys and allowed statuses: `server/core/models/user/access_request.py` and `server/migrations/versions/f5a1b2c3d4e5_add_user_access_request_feature.py`.
- Liveness endpoint: `server/core/server.py` (`GET`/`HEAD /healthz`).

This is source verification only. The UAT coordinator must confirm the deployed image's commit/build corresponds to the reviewed code and that its Entra settings, redirect URI, API base URL, and email/OTP delivery are configured for UAT.
