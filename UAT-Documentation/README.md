# UAT Documentation

> Operations: [CI/CD deployment](../Documentation/14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](../Documentation/15-Expiry-and-Secret-Rotation.md). Verify deployed UAT
> build and configuration before executing sign-in tests.

UAT pack for HairDrama Internal (Procure), focused on Microsoft Entra sign-in and access requests.

**Verification basis:** The route names, labels, statuses, and flows below were checked against the current repository source. This does not prove that a deployed UAT build contains the same source. Before execution, record the deployed build/commit and confirm it includes these changes.

## Documents

| File | Purpose |
|---|---|
| `UAT-Test-Plan.md` | Scope, roles, entry/exit criteria, defect handling |
| `UAT-Test-Scripts.md` | Step-by-step cases to execute |
| `UAT-Execution-Log.csv` | One row per case run (tester, build, result, evidence) |

## Before you start

1. Confirm the UAT URL and build/release id with the coordinator.
2. Use only approved UAT test accounts and synthetic data.
3. Record Pass / Fail / Blocked / Not Run in the execution log.
4. Do not put passwords, OTPs, tokens, cookies, or production personal data in screenshots or logs.

## Quick reference (source-verified)

- Login page: `/auth/login` — button **Sign in with Microsoft**
- Vendor login: `/auth/vendor`
- Super Admin review: `/users` → **Access Requests** tab (`/users?tab=access-requests`)
- Request actions: **Approve** (select a role) and **Block**. Approval rejects Vendor role ID 6 at the backend; the UI role list may still expose it, so include the negative case in the scripts.
- Request statuses: `pending` / `approved` / `blocked`
- API liveness only: `GET` or `HEAD /healthz` → `{"status":"healthy"}`. This confirms process liveness only, not database, Redis, email, or other dependency readiness.

## Behavior included in the current source fix

When an unknown Entra identity with an already-blocked request signs in again, the backend retains the request's `blocked` status and now returns a distinct `access_request_blocked` callback status. The callback page displays a blocked-request message and does not create a session. Verify this behavior in the deployed UAT build; this source change alone does not confirm deployment.

## Source traceability

The source review covered `client/components/login-form.tsx`, `client/app/auth/microsoft/callback/page.tsx`, `client/components/users-page.tsx`, `client/middleware/services/UsersService.ts`, `server/core/apis/user/user.py`, `server/core/models/user/access_request.py`, the access-request migration under `server/migrations/versions/`, and `/healthz` in `server/core/server.py`. These references describe the checked-out repository; verify the deployed UAT build/commit before execution.
