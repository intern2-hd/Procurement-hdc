# Microsoft Entra Access Request Flow

> Operations: [CI/CD deployment](14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](15-Expiry-and-Secret-Rotation.md). Verify deployed UAT
> build and configuration before executing sign-in tests.

**System:** HairDrama Internal (Procure)  
**Audience:** UAT testers, Super Admins, support, and developers  
**Source basis:** Checked against the repository implementation on 21 October 2026. This describes the checked-out code; verify the deployed UAT build before treating it as deployed behavior.

## Purpose and access rule

Microsoft Entra authenticates the person's organizational identity. Procure separately decides whether that identity has an active Procure user account. A successful Microsoft sign-in alone does not grant Procure access.

For an authenticated Entra identity with no matching Procure user, the backend creates or reuses a pending access request. It issues no Procure JWT. A Super Admin must approve the request and assign an eligible internal role before the person can enter Procure.

## End-to-end flow

```mermaid
sequenceDiagram
    actor Person
    participant UI as Procure login page
    participant API as Procure backend
    participant Entra as Microsoft Entra / Graph
    participant DB as Procure PostgreSQL
    participant Redis
    actor Admin as Super Admin

    Person->>UI: Select Sign in with Microsoft
    UI->>API: GET /user/microsoft/login
    API->>Redis: Store OAuth flow + browser-state binding (10 min)
    API-->>Person: Redirect to Microsoft sign-in
    Person->>Entra: Authenticate and consent to requested sign-in scope
    Entra-->>API: GET /user/microsoft/callback?code=...&state=...
    API->>Redis: Validate and consume OAuth state; validate browser cookie
    API->>Entra: Redeem code; request signed-in profile from Graph /me
    Entra-->>API: Verified profile (email/UPN, object ID, display name)
    API->>DB: Find Procure user by normalized email

    alt Active internal Procure user
        API->>Redis: Store one-time handoff code -> user ID (60 sec)
        API-->>UI: Redirect to frontend callback with code
        UI->>API: POST /user/microsoft/exchange
        API->>Redis: Atomically consume handoff code
        API->>DB: Re-fetch user and check active status/non-vendor role
        API-->>UI: Issue Procure JWT
    else No matching Procure user
        API->>DB: Find pending/most-recent request by Entra tenant + object ID
        alt Existing pending request
            API->>DB: Refresh email and display name; keep one pending request
        else Latest request is blocked
            API-->>UI: Redirect with access_request_blocked; no JWT
        else No pending or blocked request
            API->>DB: Insert pending request
            API-->>UI: Redirect with request_pending; no JWT
        end
    else Procure user is pending or blocked
        API-->>UI: Redirect with account status; no JWT
    end

    Person->>UI: Sees the relevant status message
    Admin->>UI: Open Users > Access Requests
    UI->>API: GET /user/access-requests/list (Super Admin JWT)
    API->>DB: Return pending requests only
    Admin->>UI: Approve with role, or Block
    UI->>API: POST approve or block endpoint
    API->>DB: Provision/activate user and delete request, or mark it blocked
```

## Requester outcomes

| Condition after Microsoft authentication | Procure result | User-facing outcome |
|---|---|---|
| An active, non-vendor Procure user matches the normalized email | A short-lived, one-time handoff is exchanged for a Procure JWT after the backend rechecks the user record | Sign-in completes and the user is routed according to their role |
| No Procure user matches | A `pending` request is created, or the existing pending request is refreshed | “Access request submitted.” The message says the Super Admin must review it. No Procure session is created. |
| Matching Procure user has `pending` status | Sign-in stops | Pending-approval message; no session |
| Matching Procure user has `blocked` status | Sign-in stops | Account-blocked message; contact the administrator; no session |
| Latest request for this Entra identity is `blocked` and there is no matching Procure user | Sign-in stops; the blocked request is retained | Request-declined message; contact the administrator; no session |
| Matching Procure user is a Vendor (role ID 6) | Microsoft sign-in is rejected | Use the vendor sign-in method; no Entra Procure session |
| Entra callback, state/cookie check, code redemption, Graph profile, or request persistence fails | Sign-in stops | Error message; no Procure JWT |

**Important:** The “request submitted” outcome requires completing the Microsoft sign-in step. Merely being present in the organization's Entra directory does not create a Procure request. The application obtains the identity of the signed-in person from Microsoft Graph `/me`; it does not search the whole directory for arbitrary accounts.

## Super Admin review

1. Sign in as a Procure user whose `is_super_admin` flag is `true`. This is a separate boolean privilege; Admin role ID 1 or Dev role ID 7 alone does not grant it.
2. Open **Users** and select **Access Requests** (`/users?tab=access-requests`). The UI tab is shown to Super Admins.
3. Review the pending request and, to approve, select an eligible internal role and choose **Approve**. Vendor role ID 6 is explicitly rejected by the backend.
4. On approval, the backend creates or activates the Procure user, sets the chosen role, and deletes the access-request row in the same database transaction. The request disappears from the pending queue. A best-effort approval email is attempted; email failure does not undo the database approval.
5. The requester signs in with Microsoft again. The now-active Procure user is matched and can complete the handoff.
6. To deny access, choose **Block**. The row remains in the database with `blocked` status, but the Access Requests list returns pending rows only, so it leaves the review queue. A later Entra sign-in is denied with the declined message.

The current UI/API has no in-app action to reopen a blocked request. If a blocked decision needs reconsideration, use the organization's approved support procedure; do not tell the requester that signing in again will submit a new request.

**Record-retention note:** Approval removes the row from `access_requests`; this flow does not retain an approved-request audit entry in that table. Blocking retains a row with its reviewer and review timestamp. Do not describe the Access Requests tab as an approval-history screen.

## Identity, records, and session safeguards

- Entra callback profile email is `mail`, falling back to `userPrincipalName`, then trimmed and lowercased. Procure user matching is case-insensitive by email.
- Requests store email, display name, Entra tenant ID, Entra object ID, status, request/review timestamps, and optional reviewer/role fields. The tenant ID comes from backend configuration; the object ID comes from the authenticated Graph profile.
- Pending requests are deduplicated by Entra tenant/object ID and normalized email. A repeated sign-in refreshes the pending request's email/name instead of making another pending row.
- The OAuth flow state is short-lived and bound to an HttpOnly browser cookie. The callback validates and consumes it before processing the Microsoft response.
- The callback clears any cached Procure auth state before handling the Entra result. Pending/blocked/error outcomes create no Procure JWT.
- Successful Entra sign-in uses a one-time Redis handoff value containing a user reference, not a JWT. The exchange consumes it atomically, reloads the user from PostgreSQL, and rejects a deleted, inactive, or Vendor account before issuing a JWT. This closes the gap where a user is deleted or blocked after the Microsoft callback but before exchange.
- Password login is a separate flow. Entering an email and password does not initiate an Entra access request; a person without a Procure user should use **Sign in with Microsoft** to request access.

## UAT checks

Use approved test identities and a non-production environment. Record the deployed build/commit, actual result, and sanitized evidence in the UAT tracker. Never capture passwords, authorization codes, JWTs, cookies, or production personal data.

| Case | Action | Expected result |
|---|---|---|
| New Entra identity | Complete Microsoft sign-in for an identity absent from Procure users and access requests | One pending request appears for Super Admin; requester sees submitted-for-review message; no Procure session |
| Repeat pending sign-in | Sign in again as the same identity | Still one pending row; requester sees pending message; no session |
| Super Admin gate | Call/open Access Requests as a normal user | Access denied by backend; tab is not available in UI |
| Approve | Super Admin selects an eligible non-Vendor role and approves | User becomes active; request row is deleted and disappears from the queue; approval email is attempted |
| Sign in after approval | Requester completes Microsoft sign-in again | Active Procure session is created and role-based routing occurs |
| Reject Vendor role | Attempt to approve with role ID 6 | Backend rejects approval; no Vendor user is provisioned through Entra |
| Block | Super Admin blocks a pending request | Request leaves pending queue; subsequent Microsoft sign-in shows declined message; no Procure session |
| Deleted user with a legacy approved request row, if one exists in the test database | Remove the Procure user in the test environment, then sign in with that Entra identity | User is treated as unknown and a fresh pending request is created unless a newer blocked request exists; no session |
| Existing blocked Procure user | Sign in with Microsoft for a user row whose status is blocked | Account-blocked message; no session |
| Stale handoff | Delete/block the user after callback but before exchanging the one-time code | Exchange rejects sign-in; no JWT is issued |
| Password-only attempt | Submit email/password for an identity with no Procure user | Generic invalid-credentials response; no access request is created |

## Endpoints and source map

These routes are registered under the `/user` prefix. Admin endpoints require a valid Procure JWT and a database user with `is_super_admin = true`.

| Route | Purpose |
|---|---|
| `GET /user/microsoft/login` | Start Entra authorization-code flow |
| `GET /user/microsoft/callback` | Validate callback, obtain Graph identity, route to sign-in/request/denial outcome |
| `POST /user/microsoft/exchange` | Consume one-time handoff and issue Procure JWT after a live user check |
| `GET /user/access-requests/list` | List pending requests for Super Admin review |
| `POST /user/access-requests/{request_id}/approve` | Provision/activate user and delete approved request |
| `POST /user/access-requests/{request_id}/block` | Mark pending request blocked |
| `POST /user/login` | Separate email/phone + password login; does not submit Entra requests |

Implementation references:

- `client/components/login-form.tsx` — Microsoft button and persisted access-result notice.
- `client/app/auth/microsoft/callback/page.tsx` — callback messages and no-session handling.
- `client/stores/authStore.ts` — one-time-code exchange, auth clearing, and JWT validation.
- `client/components/users-page.tsx` — Super Admin access-request tab and actions.
- `server/core/libs/entra_auth.py` — MSAL authorization-code flow and Graph `/me` profile retrieval.
- `server/core/apis/user/user.py` — callback decisions, handoff exchange, login, listing, approval, and block endpoints.
- `server/core/models/user/access_request.py` — access-request fields, statuses, and pending-request uniqueness.
- `server/migrations/versions/f5a1b2c3d4e5_add_user_access_request_feature.py` — initial access-request schema.
- `server/migrations/versions/e2f7a6c91b30_allow_repeated_entra_access_requests.py` — pending-only uniqueness for repeat requests after prior decisions.
- `server/migrations/versions/a7c9e42b1d60_delete_approved_access_request_history.py` — remove legacy approved rows during migration; downgrade cannot reconstruct deleted rows.

## Deployment and operational note

This guide reflects repository source only. Before UAT, confirm that the deployed frontend and backend images contain the intended commit, the database has the required access-request migrations, Entra redirect/callback configuration matches the deployed URLs, and Redis/PostgreSQL are reachable. A successful HTTP `200` from Microsoft or the callback does not by itself prove that a Procure session was issued; verify the final UI outcome and user/session state without exposing tokens.
