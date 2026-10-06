# Entra Sign-In and Access Request Changes

This document summarizes the files used by the Entra sign-in and access-request feature, what each file is responsible for, and what the database migration changes.

## Database migration

### `server/migrations/versions/f5a1b2c3d4e5_add_user_access_request_feature.py`

This Alembic migration changes the database schema:

- Adds `users.status`, defaulting existing and new rows to `active`, with allowed values `active`, `pending`, and `blocked`.
- Adds an index and check constraint for `users.status`.
- Adds `users.is_super_admin`, defaulting to `false`.
- Creates `access_requests`, which stores the verified Entra email, display name, tenant and object IDs, request status, assigned role, reviewer, and request/review timestamps.
- Adds foreign keys, uniqueness protections, a status check constraint, and an index to support request listing.

Editing or generating this file does not alter the database. Apply a reviewed migration separately with Flask-Migrate, after confirming the configured database is the intended development database:

```powershell
Set-Location "server"
flask --app core/server.py db upgrade
```

## Backend files

### `server/core/apis/user/user.py`

The main user API and the central backend for this flow:

- Starts Microsoft sign-in at `/user/microsoft/login`.
- Handles Microsoft's return at `/user/microsoft/callback`, validates the flow, and checks the verified identity against `users`.
- For an unknown identity, creates or updates a pending row in `access_requests`; a persistence failure is returned as a failure status rather than a successful request status.
- For an active user, creates a short-lived one-time login code; `/user/microsoft/exchange` consumes it and returns the Procure JWT.
- Provides the Super Admin-only access-request list, approve, and block endpoints.
- Provides user status and Super Admin permission management endpoints with safeguards.
- Denies Microsoft sign-in for Vendor accounts, which use the Vendor login flow.

### `server/core/libs/entra_auth.py`

Contains Microsoft Entra/MSAL helpers to build the authorization flow, redeem Microsoft's authorization code, and retrieve the signed-in profile from Microsoft Graph.

### `server/core/models/user/access_request.py`

SQLAlchemy model for the existing `access_requests` table. Defines its fields, constraints, indexes, and lookup/list query helpers. It describes database records; it does not itself create the table.

### `server/core/libs/user_helper.py`

Contains shared authorization helpers. The role-check decorator can allow an active Super Admin through selected role-protected routes without changing the user's Procure role.

### `server/core/apis/user/role.py`

Role API changes let active Super Admins load the roles needed by the access-request approval UI, in addition to the existing allowed roles.

### `server/core/libs/jwt.py`

JWT validation checks the user's current account status so pending or blocked accounts cannot use a Procure JWT. Error handling was also narrowed so downstream handler failures are not incorrectly reported as JWT authentication failures.

## Frontend files

### `client/app/auth/microsoft/callback/page.tsx`

Handles the browser return from the backend callback. It shows the result for a pending request, blocked account, failed request submission, or sign-in error; on success it passes the one-time code to the auth store.

### `client/stores/authStore.ts`

Exchanges the Microsoft one-time code for the Procure JWT, validates the session, and stores the authenticated user state. It also parses backend login errors so account-status messages can be shown instead of a generic error.

### `client/middleware/services/UsersService.ts`

Defines frontend HTTP calls for listing, approving, and blocking access requests, and for changing account status or Super Admin permission. Authorization is enforced by the backend, not by this client wrapper.

### `client/components/users-page.tsx`

Renders the Users, Vendors, and Super Admin Access Requests tabs. It handles request search/status filters, role selection, approve/block actions, and the User Directory controls. Styling changes improve readability and distinguish account/request statuses; they do not change the API workflow.

### `client/components/login-form.tsx`

Shows password and magic-link authentication errors in a persistent inline alert, including pending/blocked account messages, instead of relying only on a transient toast.

## Supporting documentation

### `user_access_request_plan.md`

Describes the intended feature scope, status behavior, Super Admin safeguards, and UAT sequence. Treat implementation as the source of truth where the plan and current behavior differ.

## High-level request lifecycle

1. Microsoft authenticates an employee and the backend obtains the verified profile.
2. The callback checks whether that email has an active Procure account.
3. If no Procure account exists, the backend stores a pending `access_requests` row and returns a pending result; it does not create an active user or issue a Procure JWT.
4. A Super Admin lists and reviews the request.
5. Approval creates or activates a Procure user with the selected non-Vendor role; blocking records a blocked request without creating a user.
6. The requester signs in through Microsoft again. If approved and active, the callback issues a one-time handoff code that the frontend exchanges for a Procure JWT.

## Current implementation notes

- Super Admin is a boolean `users.is_super_admin` permission, not a new Procure role.
- Access-request status (`access_requests.status`) records the review decision; account status (`users.status`) controls whether a Procure account can sign in.
- The unknown-user callback logs and returns a failure result if request persistence fails; it must not report that the request was submitted in that case.
- The approval endpoint attempts to email the requester. A new-request notification to Super Admins is described in the plan but is not implemented in the callback described above.
- Synthetic rows inserted directly into a local database can test listing and review actions, but they do not test Entra identity verification or callback request creation.
