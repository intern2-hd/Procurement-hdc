# HairDrama UAT Test Scripts

**Rule:** Run only on the designated UAT environment with approved test identities.

## Case list

| ID | Priority | Journey |
|---|---|---|
| UAT-ENV-01 | Must | App and API connectivity |
| UAT-ENTRA-01 | Must | Existing Procure user — Microsoft sign-in |
| UAT-ENTRA-02 | Must | Unknown Entra user — access request created |
| UAT-ENTRA-03 | Must | Super Admin Approves request |
| UAT-ENTRA-04 | Must | Pending request — no app access |
| UAT-ENTRA-05 | Must | Super Admin Blocks request — access stays denied |
| UAT-ENTRA-06 | Must | Repeat sign-in does not create duplicate requests |
| UAT-ENTRA-07 | Must | Non-Super Admin cannot review requests |
| UAT-ENTRA-08 | Must | Vendor role cannot be granted through Entra approval |
| UAT-AUTH-01 | Must if enabled | Password login |
| UAT-AUTH-02 | Must if enabled | Magic-link login |
| UAT-AUTH-03 | Must if enabled | Vendor OTP login |
| UAT-ROLE-01 | Must | Role boundary |
| UAT-SVC-01 | Must | General service coverage |
| UAT-BIZ-01 | Must | Critical business workflow (owner-supplied steps) |

---

## UAT-ENV-01 — App and API connectivity

**Preconditions:** UAT URL and build id provided; tester has a permitted UAT account.

**Steps**

1. Open the UAT URL in a supported browser.
2. Confirm the page loads (no cert error, redirect loop, or blank page).
3. Open `/auth/login`.
4. Sign in and open one read-only page allowed for that account.
5. If coordinator authorizes it, open UAT API `GET /healthz`.

**Expected:** App talks to UAT backend. Health check returns `{"status":"healthy"}`. Browser is not calling production.

**Evidence:** Build/env, timestamp, sanitized page (and health response if used).

**Fail immediately if:** Production endpoint, unexpected redirect, or exposed secret.

---

## UAT-ENTRA-01 — Existing user signs in with Microsoft

**Preconditions:** Entra identity enabled; matching active Procure user (same email); role known and not Vendor (6).

**Steps**

1. Start signed out (clean session).
2. On `/auth/login`, click **Sign in with Microsoft**.
3. Complete Entra auth as the test identity.
4. Confirm landing page and signed-in identity.
5. Open one page allowed for that role.
6. Sign out; optional second clean session if session coverage is required.

**Expected:** User lands in the app with the existing Procure role. No new Access Request row for this user.

**Evidence:** Masked identity, role, landing page. Optional: Access Requests list before/after (Super Admin).

---

## UAT-ENTRA-02 — Unknown Entra user creates access request

**Preconditions:** Entra-only identity can authenticate; confirmed no matching Procure user and no prior access request for this Entra tenant/object identity. Super Admin available.

**Steps**

1. Confirm via approved admin procedure that the email is not in Procure users.
2. Clean session → `/auth/login` → **Sign in with Microsoft**.
3. Authenticate as the Entra-only identity.
4. Note the message shown (expect toast: *Your access request has been sent for review. Please try again later.*). Confirm return to login; no app session.
5. Do not create a user manually.
6. As Super Admin, open `/users` → **Access Requests**.
7. Find the request for that identity; note status (**pending**) and timestamp.

**Expected:** Entra auth alone does not grant Procure access. A pending Access Request appears for Super Admin review, keyed to this Entra tenant/object identity. Protected modules stay closed (including direct URL).

**Evidence:** Redacted toast/login result + Super Admin request row/status.

---

## UAT-ENTRA-03 — Super Admin Approves

**Preconditions:** UAT-ENTRA-02 left a **pending** request. Super Admin knows which non-Vendor role to assign.

**Steps**

1. As Super Admin, open **Access Requests**.
2. Locate the UAT-ENTRA-02 request.
3. Select the intended role (not Vendor / 6).
4. Click **Approve**. Record the role.
5. As the requester: sign out if needed, then **Sign in with Microsoft** again (or refresh per owner guidance).
6. Open pages allowed for the assigned role; try one disallowed page/URL if safe.
7. Super Admin: confirm request status is **approved**.

**Expected:** Requester gets an active Procure account with the chosen role only (not Super Admin unless that was intentionally set elsewhere). Request shows **approved**. Approval does not grant Super Admin by itself.

**Evidence:** Request before/after, assigned role, one allowed page, one denied page.

---

## UAT-ENTRA-04 — Pending still unauthorized

**Preconditions:** Separate Entra-only identity with an unresolved **pending** request (or safely restored pending state).

**Steps**

1. Sign in with Microsoft as that identity.
2. Confirm pending/no-access outcome (same review toast / return to login).
3. Try one protected URL supplied by the owner.
4. Refresh / new tab as directed.
5. Super Admin confirms request still **pending**.

**Expected:** No protected access via navigation, refresh, or new session. Request stays pending for Super Admin.

**Evidence:** Denied/pending screen + request status. Do not capture tokens or storage.

---

## UAT-ENTRA-05 — Super Admin Blocks

**Preconditions:** Separate pending Entra-only request. Super Admin authorized to Block in UAT.

**Steps**

1. As Super Admin, locate the request.
2. Click **Block**. Confirm status becomes **blocked**.
3. As the requester, sign out and sign in with Microsoft again.
4. Confirm still no Procure session / protected access.
5. Try the protected URL directly.

**Expected:** No access after Block. Blocking does not create a Procure user; request status stays **blocked**. On repeat sign-in, the request is reused, no new pending request is created, and the callback displays: *“Your access request was blocked. Please contact your administrator if you need access.”* No Procure session is issued. Record **Fail** if the deployed build instead shows the pending-review message or grants access.

**Evidence:** Final request status **blocked** + denied access.

---

## UAT-ENTRA-06 — Repeat sign-in / no duplicate requests

**Preconditions:** Entra-only identity already has a **pending** request. Owner confirms re-test is safe.

**Steps**

1. Sign out; sign in with Microsoft again with the same identity.
2. Optional second clean session.
3. Super Admin: count matching Access Requests for that Entra identity / email.

**Expected:** The same request row is reused by Entra tenant/object ID; email/display name may update. Its status remains unchanged (pending stays pending; approved stays approved; blocked stays blocked). No duplicate request row or unauthorized user account is created. For a pending request, one active Procure user is created only after approval.

**Evidence:** Request count and status after repeats.

---

## UAT-ENTRA-07 — Non-Super Admin cannot review access requests

**Preconditions:** A normal authenticated Procure user whose `is_super_admin` flag is false; an approved way to inspect the UAT API response without exposing credentials or tokens in evidence.

**Steps**

1. Sign in as the non-Super Admin user and open `/users`.
2. Confirm the **Access Requests** tab is not shown.
3. Using the approved UAT API inspection method, request the access-request list endpoint with this user's authenticated session.
4. If the test tooling permits, repeat against the approve and block endpoints using a safe pending test request, without submitting a valid decision.

**Expected:** The Access Requests tab is absent. The list/approve/block endpoints return HTTP 403 for the non-Super Admin. No request or user state is changed. Do not include session tokens in screenshots or logs.

**Evidence:** UI tab state and redacted HTTP status/response; confirm no state change.

---

## UAT-ENTRA-08 — Vendor role is rejected for Entra approval

**Preconditions:** A pending Entra-only request and a Super Admin. Run only if Vendor appears in the role selector or if the owner has an approved API-level negative-test procedure.

**Steps**

1. As Super Admin, open `/users?tab=access-requests` and select the pending test request.
2. Attempt to approve it with the Vendor role (role ID 6) using the approved test method.
3. Recheck the request status and confirm whether a Procure user was created or activated.

**Expected:** Backend rejects Vendor role for Microsoft sign-in (HTTP 403 at the API). Request remains **pending**, and no Procure user is created/activated by this failed attempt. The current UI may list Vendor in the selector because it renders the role catalog; if selectable, this is a usability issue to report, but the backend must still reject it.

**Evidence:** Redacted rejection status, unchanged request state, and no created/activated user.

---

## UAT-AUTH-01 — Password login

**Preconditions:** Password login enabled; approved UAT account.

**Steps:** Sign in on `/auth/login` with email/phone + password; confirm role; sign out; try one wrong password.

**Expected:** Valid credentials work; invalid rejected without leaking secrets. Do not record the password. N/A only if owner confirms method disabled.

---

## UAT-AUTH-02 — Magic-link login

**Preconditions:** Magic link enabled; approved test mailbox.

**Steps:** Request magic link; open once; confirm account/role. Reuse/expired-link check only if owner says it is safe.

**Expected:** Valid link signs in the intended user. Never put the link/token in evidence. N/A only with owner confirmation.

---

## UAT-AUTH-03 — Vendor OTP login

**Preconditions:** Vendor OTP enabled; approved vendor identity and delivery channel. Use `/auth/vendor`.

**Steps:** Send OTP → Verify OTP; confirm vendor-scoped access; one wrong OTP if permitted.

**Expected:** Valid OTP grants only that vendor access; invalid rejected. Do not capture OTP. N/A only with owner confirmation.

**Note:** Vendor accounts (role 6) must not succeed via **Sign in with Microsoft** (expect *Your Procure account is not authorized for Microsoft sign-in.*).

---

## UAT-ROLE-01 — Role boundary

**Preconditions:** Owner names at least two UAT roles and safe allow/deny pages or URLs.

**Steps:** Sign in as each role; open an allowed function; try a disallowed one via menu and direct URL; compare UI and server response.

**Expected:** Role limited to approved functions/data. Hidden menu alone is not enough if direct URL still works. Record exact role and resource.

---

## UAT-BIZ-01 — Critical business workflow

**Preconditions:** Business owner supplies workflow name, steps, test data, expected result, and cleanup before the run.

**Steps:** Follow the owner’s script with synthetic UAT data. Record key inputs and resulting status/records.

**Expected:** Agreed business result, correct data relationships, visible to the right roles. Do not invent module steps here — attach or replace with module-specific scripts for this cycle.

---

## UAT-SVC-01 — General service coverage

**Preconditions:** Tester has an approved UAT account and knows which services are available to their assigned role. Use approved UAT data.

**Steps:** Go through each Procure service available to your role and verify that it opens, completes its normal task, and shows the expected result. Record each service checked and any failure in the execution log or team tracker. Do not use Production data or perform unapproved destructive actions.

**Expected:** Each service tested works as expected for the tester's role. Record Pass / Fail / Blocked for the case and identify the failing service and steps when reporting a defect.
