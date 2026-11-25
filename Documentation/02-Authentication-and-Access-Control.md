# Authentication & Access Control

> **Version:** 2.0 | **Last Updated:** October 2026

---

> Operations update 2026-11-05: employee SSO credentials and GitHub deployment OIDC
> are separate identities. Use [CI/CD](14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](15-Expiry-and-Secret-Rotation.md) for deployment trust, credential
> expiry and renewal; normal OTP/session expiry is application behavior.

## 1. Overview

HairDrama Internal uses a **stateless, JWT-based authentication system**. Every protected API route requires a valid JSON Web Token in the `Authorization` header. The system supports four distinct login methods, each designed for a specific user type:

| Method | Who Uses It | Entry Point |
|---|---|---|
| Email / Phone + Password | All internal staff | `/auth/login` |
| Magic Link (Email or WhatsApp) | All internal staff | `/auth/login` |
| Vendor OTP (SMS / WhatsApp) | Vendors (Role 6) | `/auth/vendor` |
| Microsoft Entra SSO | Internal staff with organization Microsoft accounts | `/auth/login` → "Sign in with Microsoft" |

All four methods ultimately produce a **JWT token** that the frontend stores in `localStorage` via the Zustand `authStore`. Every subsequent API call carries this token in the `Authorization: Bearer <token>` header.

---

## 2. Roles & Access Control

Roles are stored in the `user_role` database table and assigned to each user record. The role ID controls both backend route access (via decorators) and frontend navigation (via `config/permissions.ts`).

| Role ID | Name | Access Level |
|---|---|---|
| `1` | **Admin** | Full access to all modules. Can create and manage users. |
| `2` | **Production** | Procurement PRs, production tasks, manufacturing plans, dashboards. |
| `3` | **Sales** | Dashboards, project tickets, warehouse enquiry. |
| `4` | **Warehouse** | Gate entries, QC, packing, manifests, purchase lists. |
| `5` | **Marketing** | Procurement PRs, projects, warehouse. |
| `6` | **Vendor** | External. No password. OTP/magic link only. Restricted to shopping and RFQ portal. Cannot use Microsoft sign-in. |
| `7` | **Dev** | Same as Admin plus system-level overrides. Full access. |
| `8` | **Dummy** | Placeholder/test account. Minimal access. |
| `9` | **Merchandise** | Procurement, project management, warehouse. |
| `10` | **Finance** | Dashboards, procurement payments, purchase lists. |
| `11` | **None** | No meaningful access. Restricted placeholder. |
| `12` | **Security** | Procurement processing and gate area access. |
| `13` | **Worker (Production)** | Worker Dashboard only — view their own assigned tasks. |

### Super Admin Flag

In addition to role IDs, a separate boolean column `is_super_admin` exists on the `users` table. This flag is **independent of role** and grants the ability to review, approve, and block Access Requests from Microsoft Entra-authenticated users who do not yet have a Procure account. Being an Admin (Role 1) or Dev (Role 7) does **not** automatically confer Super Admin privileges.

### How Access Control Is Enforced

**Backend:** Every protected API route uses two chained Python decorators:

```python
@check_jwt           # Decodes and validates the JWT; extracts user_id and role
@role_required([1, 7])  # Checks if the user's role is in the permitted list
```

If `check_jwt` fails (expired or invalid token), the server returns `401 Unauthorized`. If `role_required` fails, it returns `403 Forbidden`.

**Frontend:** The `config/permissions.ts` file is the single source of truth for which roles can see which navigation links and pages. Each page additionally wraps itself in the `withAuth(Component, [allowedRoles])` higher-order component, which redirects unauthorized users before the page content even renders.

---

## 3. Login Flows

### 3.1 Standard Login — Email / Phone + Password

```
User enters email (or phone) and password on /auth/login
                    │
                    ▼
            POST /user/login
                    │
                    ▼
    Backend: User.get_by_identifier(email OR phone)
             → bcrypt.check_password_hash(stored_hash, input_password)
                    │
              ┌─────┴─────┐
           Invalid       Valid
              │             │
         Return 401    create_jwt(user_id, role)
                             │
                             ▼
                    Returns { token }
                             │
                             ▼
        Frontend (authStore.ts): stores token in localStorage
                             │
                             ▼
            validationToken() → POST /user/checkjwt
                             │
                             ▼
         Backend returns { id, email, user_role }
                             │
                             ▼
    Zustand stores { user: { id, email, role }, token }
                             │
                             ▼
       User lands on Home Page with role-based navigation
```

### 3.2 Magic Link Login

Magic links allow passwordless login via a one-time URL sent to the user's registered email or WhatsApp number.

```
User enters email or phone on /auth/login → requests magic link
                    │
                    ▼
    POST /user/magic-link/request
                    │
                    ▼
    Backend: generates random UUID token
             → stores in Redis: key = "magic_link:{token}", value = user_id
             → TTL: 15 minutes
             → sends link via email or WhatsApp:
               https://procure.hairdrama.in/auth/login/verify?token={token}
                    │
                    ▼
       User receives and clicks the link
                    │
                    ▼
    Frontend at /auth/login/verify calls:
    POST /user/magic-link/verify  { token: "..." }
                    │
                    ▼
    Backend: reads user_id from Redis key
             → deletes key (one-time use)
             → generates JWT → returns { token }
                    │
                    ▼
            User is logged in
```

Key properties of magic links:
- **One-time use** — the Redis key is deleted immediately upon verification.
- **15-minute expiry** — expired tokens return a clear error message.
- **No password required** — suitable for users who do not have or have forgotten their password.

### 3.3 Vendor OTP Login

Vendors (Role 6) have no password. Their only login method is a phone-based OTP. They access a separate login page at `/auth/vendor`.

```
Vendor enters registered phone number on /auth/vendor
                    │
                    ▼
    POST /user/vendor/send-otp
                    │
                    ▼
    Backend: generates a 6-digit OTP
             → stores in Redis: key = phone_number, value = OTP
             → TTL: 15 minutes
             → sends OTP via SMS or WhatsApp
                    │
                    ▼
        Vendor enters the received OTP
                    │
                    ▼
    POST /user/vendor/verify-otp  { phone, otp }
                    │
                    ▼
    Backend: reads OTP from Redis
             → validates match
             → deletes key
             → generates JWT → returns { token }
                    │
                    ▼
    Frontend: stores token → validates → vendor sees /shop or RFQ pages only
```

Vendor-specific routing rules:
- Vendors (Role 6) are **blocked** from Microsoft sign-in.
- The logo is non-clickable for vendors.
- On logout, vendors are redirected to `/auth/vendor` instead of `/auth/login`.
- Navigation is restricted to shopping and RFQ-related pages only.

### 3.4 Microsoft Entra SSO

Internal users with a company Microsoft account can sign in using the "Sign in with Microsoft" button on `/auth/login`. This flow uses the **OAuth 2.0 Authorization Code** flow via Microsoft Entra (Azure AD).

```
User clicks "Sign in with Microsoft" on /auth/login
                    │
                    ▼
    Frontend redirects to Microsoft Entra authorization endpoint
    (state parameter stored in browser session to prevent CSRF)
                    │
                    ▼
    User authenticates with Microsoft credentials
                    │
                    ▼
    Entra redirects back to:
    /auth/microsoft/callback?code=...&state=...
                    │
                    ▼
    Frontend passes code to backend:
    POST /user/microsoft/callback  { code, state }
                    │
                    ▼
    Backend: validates state against session
             → redeems authorization code with Microsoft
             → reads identity profile from Microsoft Graph API
               (email from "mail" field, falling back to "userPrincipalName")
             → normalizes email to lowercase
                    │
           ┌────────┴────────────────────────────────────────┐
           │                                                  │
    Email matches active          Email does not match
    Procure user                  any Procure user
           │                                                  │
           ▼                                                  ▼
    Issues a short-lived,         Creates or reuses an
    one-time handoff code         access_request record
           │                      (keyed by Entra tenant ID
           ▼                       + Entra object ID)
    Frontend exchanges handoff         │
    code for Procure JWT token         ▼
           │                    Returns pending-review
           ▼                    message to user.
    User routed to home         No Procure JWT issued.
    page with their role
```

**Matched but pending/blocked:** If the matching Procure user exists but their account status is `pending` or `blocked`, sign-in is stopped and the user receives the corresponding status message with no session issued.

**Vendor accounts:** Vendor (Role 6) accounts are explicitly rejected for Microsoft sign-in. The backend returns an error directing the vendor to use `/auth/vendor`.

---

## 4. Access Request Management (Microsoft Entra)

When a user successfully authenticates with Microsoft but has no matching Procure account, the system creates an **access request** rather than granting automatic access.

### Access Request Lifecycle

```
Unknown Entra user authenticates with Microsoft
                    │
                    ▼
    Backend creates access_request record:
    { email, display_name, entra_tenant_id, entra_object_id, status: "pending" }
    (Repeat sign-ins reuse the same record — no duplicates)
                    │
                    ▼
    User sees: "Your access request has been sent for review."
    No Procure session is issued.
                    │
                    ▼
         Super Admin opens /users → Access Requests tab
                    │
              ┌─────┴─────┐
           Approve       Block
              │             │
              ▼             ▼
    Super Admin          Request status → "blocked"
    selects a role       No user is created.
    (not Vendor/6)       Repeat sign-in shows:
              │          "Your access request was blocked."
              ▼
    Backend: creates or activates the
    matching Procure user with the chosen role
    → marks request as "approved"
    → attempts to email the requester
              │
              ▼
    Requester signs in again with Microsoft
    → now matches an active Procure user
    → receives a valid Procure JWT
    → enters the application
```

### Access Request Rules

- **Uniqueness:** Each Entra identity (tenant ID + object ID combination) maps to exactly one access request. Repeat sign-ins update the email/name fields but do not create duplicate records or reset the status.
- **Vendor role is blocked:** Even if a Super Admin attempts to approve a request with Vendor (Role 6) assigned, the backend explicitly rejects this with a `403` response.
- **Super Admin is a flag, not a role:** The `is_super_admin` boolean on the user record controls access to the Access Requests tab and API endpoints. Role ID alone does not grant this permission.
- **Failed approval email:** If the email notification to the requester fails to send, the approval is **not** rolled back. The user record is created and the request is marked approved regardless.

### Access Request Statuses

| Status | Meaning |
|---|---|
| `pending` | Created, awaiting Super Admin review. User cannot access the app. |
| `approved` | Super Admin approved. Procure user is active with the assigned role. |
| `blocked` | Super Admin blocked. No Procure user was created. Repeat sign-in is denied. |

### Where to Find It (Frontend)

- **URL:** `/users?tab=access-requests`
- **Access:** Only users with `is_super_admin = true` see this tab.
- **Actions available:** View all requests with filters (All / Pending / Approved / Blocked), Approve with role selection, Block.

---

## 5. Token Lifecycle

### JWT Structure

Tokens are generated by `create_jwt(user_id, role)` in `server/core/libs/jwt.py` using `PyJWT`. The payload contains:

```json
{
  "user_id": 42,
  "role": 2,
  "exp": 1749200000
}
```

Token expiry: **10 hours** from issuance.

### Token Validation on Every Page Load

On every page load, `authStore.ts` calls `validationToken()`, which sends a `POST /user/checkjwt` request. If the token is expired or invalid:
- `clearAuth()` is called, removing the token from `localStorage`.
- The user is silently redirected to `/auth/login` (or `/auth/vendor` for vendors).

### Backend Token Checks

Every protected Flask route runs the `@check_jwt` decorator, which:
1. Extracts the `Authorization: Bearer <token>` header.
2. Decodes the token using `PyJWT` with the `FLASKSECRETKEY`.
3. Logs `jwt_expired` or `jwt_invalid` events for security monitoring.
4. Injects `user_id` and `role` into the request context for downstream use.

---

## 6. User Management

**URL:** `/users`
**Access:** Roles 1, 7 (create/edit users); `is_super_admin` required for Access Requests tab.

### Tabs

| Tab | Description |
|---|---|
| **Users** | All internal staff accounts. Create, edit, view. |
| **Vendors** | All vendor accounts. Create, edit, view. |
| **Access Requests** | Pending/approved/blocked Entra access requests. Super Admin only. |

### Creating a User

- **Internal user:** `POST /user/create` — requires name, email (or phone), role, and optionally department. Password is set at creation and hashed with Bcrypt.
- **Vendor:** `POST /user/vendor/create` — requires name and phone number. No password is set; vendors log in exclusively via OTP.

### Worker Accounts

Workers (Role 13) are created through the Workers management section in the Admin/Dev view. Each worker account is a standard `User` record with `role = 13`, giving them access only to their personal worker dashboard at `/workers/workers_page`.

---

## 7. API Endpoints — Authentication

**Base URL (Production):** `https://hairdrama-internal.onrender.com`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/user/login` | Public | Email/phone + password login. Returns JWT. |
| `POST` | `/user/checkjwt` | JWT required | Validates token. Returns `{ id, email, role }`. |
| `POST` | `/user/magic-link/request` | Public | Sends magic link to email or WhatsApp. |
| `POST` | `/user/magic-link/verify` | Public | Verifies magic link token. Returns JWT. |
| `POST` | `/user/vendor/send-otp` | Public | Sends OTP to vendor's registered phone. |
| `POST` | `/user/vendor/verify-otp` | Public | Verifies OTP. Returns vendor JWT. |
| `POST` | `/user/microsoft/callback` | Public | Redeems Entra code; returns JWT or access request status. |
| `GET` | `/user/list` | Roles 1–5, 7, 9 | All internal users. Cached 15 min. |
| `GET` | `/user/vendor/list` | Roles 1–7, 9 | All vendors. Cached 15 min. |
| `POST` | `/user/create` | Roles 1, 7 | Create a new internal user. |
| `POST` | `/user/vendor/create` | Roles 1, 7 | Create a new vendor account. |
| `PATCH` | `/user/edit` | Roles 1, 7 | Edit an existing user. |
| `GET` | `/user/role/list` | Roles 1, 7 | List all roles. |
| `GET` | `/user/access-requests` | Super Admin only | List all access requests. |
| `POST` | `/user/access-requests/{id}/approve` | Super Admin only | Approve with selected role. |
| `POST` | `/user/access-requests/{id}/block` | Super Admin only | Block the request. |
| `GET` | `/healthz` | Public | API liveness check. Returns `{ "status": "healthy" }`. |
