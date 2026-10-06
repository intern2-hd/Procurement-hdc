# Azure UAT Preparation and Migration Plan

**Date:** 30 September 2026  
**Purpose:** Repository-grounded plan for an isolated Azure UAT environment, employee Microsoft Entra sign-in, migration rehearsal, and formal business UAT approval.

> **Plan only.** This document does not authorize production cutover, changes to live Hair Drama (HDC), or skipping security, data, integration, or business validation. All dates below are relative Day 1–Day 20 and provisional until owners confirm capacity and Azure delivery.

## 1. Executive Summary

The immediate goal is to establish a working Azure UAT environment and obtain business UAT approval within about 20 days while keeping the current production application available and unchanged.

The repository contains a Dockerized Next.js frontend and Flask backend, PostgreSQL and Redis integrations, Azure Blob helper code, employee password/magic-link login, supplier phone OTP login, and an existing Procure-issued JSON Web Token (JWT) used by the application APIs. The repository does **not** currently contain Microsoft Authentication Library (MSAL) sign-in, Entra token validation, or a UAT Azure deployment pipeline.

The main schedule dependencies are the Cloud Engineer’s Azure environment details and the Entra administrator’s tenant/application-registration details. Work that does not require credentials—source review, account-mapping decisions, test-case design, database migration analysis, and integration inventory—can proceed before those details arrive.

**Recommended approach:** preserve employee password and magic-link login while adding Entra sign-in for an approved pilot group; preserve supplier OTP; keep Procure roles as the authorization source; validate a Microsoft token on the backend and exchange it for the existing Procure JWT during initial UAT. Separately, rehearse the database migration only against the isolated UAT target. Do not use the current restore endpoint: it drops and recreates the `public` schema on the database selected by its `PG_*` environment settings.

No production cutover is part of this plan. UAT approval is not production approval.

## 2. Current Architecture from Repository Evidence

| Area | Current implementation | Evidence | Azure UAT target | Verified? |
|---|---|---|---|---|
| Frontend | Next.js 15 app-router application; React 18; standalone Docker output; `npm run build` | [client/package.json](client/package.json), [client/Dockerfile](client/Dockerfile), [client/next.config.js](client/next.config.js) | Build and run the existing frontend image in the selected Azure container service. Inject the correct UAT API address at build time or redesign for runtime configuration. | Code verified; Azure target not provisioned/verified. |
| Backend | Flask 3.1 application served by Gunicorn; Python 3.11 image; two configured Gunicorn workers and four threads | [server/requirements.txt](server/requirements.txt), [server/Dockerfile](server/Dockerfile), [server/gunicorn_config.py](server/gunicorn_config.py) | Run an immutable backend image with UAT-only configuration and identities. | Code verified; target service choice is cloud-owner input. |
| Startup | `start.sh` runs Alembic upgrade before starting Gunicorn | [server/start.sh](server/start.sh) | Run a single serialized migration/release job before starting application replicas; do not let multiple replicas race to migrate. | Code verified. |
| Database | `DB_VARIANT` selects PostgreSQL or Microsoft SQL Server; PostgreSQL URL uses `PG_*`; pool options are configured | [server/core/__init__.py](server/core/__init__.py), [server/migrations/env.py](server/migrations/env.py) | Azure PostgreSQL (if selected) with TLS, restricted network, least-privilege application identity, and separately managed migration identity. | Repository supports PostgreSQL; Azure version/network/auth remain unverified. |
| Health | Root endpoint returns status, time, and remote IP; it does not test database, Redis, Blob, or external integration readiness | [server/core/server.py](server/core/server.py) | Define separate liveness and dependency/readiness checks suitable for the chosen platform. | Code verified. |
| Redis | Flask-Caching response cache; direct Redis client for magic links, supplier OTP, and bulk-upload locks. RQ queue creation is commented out. | [server/core/__init__.py](server/core/__init__.py), [server/core/apis/user/user.py](server/core/apis/user/user.py), [server/core/apis/procurement/upload_lock.py](server/core/apis/procurement/upload_lock.py) | Use an isolated UAT Redis endpoint with TLS/auth as supported by the service. Verify cache, 15-minute token/OTP expiry, and upload-lock behavior. | Uses verified; Azure Redis settings unverified. |
| File storage | Azure Blob helper reads an Azure connection string and account key to upload, delete, and create signed URLs. Legacy OneDrive helper redirects to Azure. Some flows stage files locally. | [server/core/libs/azure_blob.py](server/core/libs/azure_blob.py), [server/core/libs/one_drive.py](server/core/libs/one_drive.py), API upload routes | Use the approved UAT Blob account/container and UAT-only access. Decide whether to replace connection-string/account-key use with managed identity; that requires code changes. | Azure helper verified; UAT account and auth method unverified. |
| Authentication | Employees use password or magic link; suppliers use phone OTP. Both receive the application’s 10-hour HS256 Procure JWT. Frontend persists it in browser local storage. | [server/core/apis/user/user.py](server/core/apis/user/user.py), [server/core/libs/jwt.py](server/core/libs/jwt.py), [client/stores/authStore.ts](client/stores/authStore.ts), [client/middleware/services/TokenService.ts](client/middleware/services/TokenService.ts) | Add Entra employee sign-in in parallel; maintain current employee fallback through UAT; keep vendor OTP separate. | Code verified; Entra tenant/app registrations absent from repository. |
| Authorization | Backend route decorators use numeric Procure role IDs; frontend also has page and navigation role lists. | [server/core/libs/user_helper.py](server/core/libs/user_helper.py), [client/components/auth/withAuth.tsx](client/components/auth/withAuth.tsx), [client/config/permissions.ts](client/config/permissions.ts) | Continue using the existing Procure account and role as authorization source after Entra identity is mapped. | Code verified. |
| Deployment | One checked-in GitHub workflow triggers a Render backup endpoint and Render deploy hook on pushes to `main`. No Azure workflow was found. | [.github/workflows/deploy.yml](.github/workflows/deploy.yml) | Create a product/UAT-only release pipeline after cloud ownership, registry, and deployment target are confirmed. Do not reuse Render hooks. | Repository workflow verified; external Vercel/Render configuration unverified. |
| Backup/restore | `pg_dumpall`/`pg_dump` create separate role, schema, and data files; helper uploads fixed names to Blob. Restore downloads those files, drops `public`, recreates it, then runs SQL restore. | [server/core/libs/backup_service.py](server/core/libs/backup_service.py), [server/core/apis/backup.py](server/core/apis/backup.py) | Use an approved, versioned source snapshot and a safe, rehearsed target-only procedure. Treat current restore route as destructive. | Code verified; backup artifact validity and actual production procedure unverified. |
| Jobs/integrations | Cron-style API routes exist; repository does not identify their external schedules. Code references email, SMS/WhatsApp, Tally, Vinculum, Google Drive/Azure adapter, marketplace files, and reports. | [server/core/apis](server/core/apis), [server/core/libs](server/core/libs), [.github/workflows/deploy.yml](.github/workflows/deploy.yml) | Inventory callers and use test endpoints/accounts or disable side effects in UAT. | Code references verified; live integrations and schedules unverified. |
| Tests | No dedicated application test directory or configured test runner was found by repository search. Frontend scripts include build/start/lint but no test script. | [client/package.json](client/package.json), [server](server) | Use a written API/UI regression pack and captured evidence; add automated tests only after approval of scope/tooling. | Search result, not proof that no external test suite exists. |

## 3. Entra Employee Sign-In — Highest Priority

### 3.1 Current employee and supplier login paths

- Employee password login is `POST /user/login`; it looks up email or phone, checks the stored password hash, and issues a Procure JWT.
- Employee magic-link request stores a random link token and user ID in Redis for 900 seconds. Verification consumes that token and issues a Procure JWT.
- Supplier phone OTP is stored in Redis for 900 seconds, then consumed to issue a Procure JWT. This flow is to remain unchanged.
- `check_jwt` validates the Procure-signed token; it does not validate Microsoft-issued tokens. The browser uses the Procure token on API calls.
- MSAL packages and Entra token-validation code were not found in source package/dependency files.

Evidence: [user routes](server/core/apis/user/user.py), [JWT helper](server/core/libs/jwt.py), [auth store](client/stores/authStore.ts), [token service](client/middleware/services/TokenService.ts), [API request helper](client/middleware/core/request.ts), [frontend package](client/package.json).

### 3.2 Recommended first-UAT design

Use MSAL in the browser with Microsoft’s OpenID Connect/OAuth 2.0 Authorization Code Flow with Proof Key for Code Exchange (PKCE). The employee signs in at Microsoft; the browser obtains a Microsoft access token intended for the Procure API. The backend validates its signature using Microsoft’s published signing keys, issuer, tenant, audience, expiry, and required API scope. The backend maps the stable `(tenant ID, object ID)` identity to an existing Procure user, verifies the user is active, reads the Procure role from the database, and issues the existing Procure JWT. Existing API routes continue to use the current Procure token while both login choices operate during UAT.

This is a recommendation requiring identity/security approval, not an implementation fact. An alternative is validating Microsoft access tokens on every API request; that is a wider change to `check_jwt` and should only be chosen after an architecture decision. Do not use a Microsoft ID token as an API access token. Do not put a client secret in browser code. SAML is not required for the proposed MSAL OpenID Connect design.

### 3.3 Decisions and Entra inputs required

Identity owner must provide through approved channels:

- Entra tenant ID and whether accounts are single-tenant/group-only.
- Owner of SPA and backend/API app registrations; whether one registration or separate registrations are approved.
- API audience, scopes/app roles, consent model, and allowed employee groups.
- Exact local and UAT callback and logout URLs, including HTTPS/domain ownership.
- Claim policy and how to handle missing/overage group claims.
- Test accounts covering allowed, denied, disabled, unmatched, and role-varied users.
- Token lifetime, conditional access, sign-out, and emergency access expectations.
- Secure location for any backend credential; never send secrets in chat, issue trackers, or code.

### 3.4 Likely code touchpoints — do not edit until decisions arrive

| Path | Current behavior | Proposed work after inputs | Acceptance check / rollback |
|---|---|---|---|
| `client/package.json` | No MSAL packages found. | Add approved MSAL browser/React packages only after versions/security approval. | Lockfile reviewed; build in product branch. Remove Entra entry point to roll back. |
| `client/app/layout.tsx` and a new auth provider/config module | Root app has current providers; no Entra provider found. | Initialize MSAL with approved tenant/client/redirect settings. No secret in client bundle. | Entra UAT login and logout work on exact registered URLs. |
| `client/components/login-form.tsx` | Password and magic-link modes exist. | Add “Sign in with Microsoft” alongside them; preserve old methods for UAT. | Existing password, magic link, and vendor screens remain functional. |
| `client/stores/authStore.ts` | Persists one Procure JWT and user/role profile to local storage. | Add MSAL account/session handling and acquire API access token; if backend exchange chosen, store resulting Procure JWT as current app session. Decide cache location with security owner. | Refresh, expiry, logout, and dual-login tests; no raw tokens in logs. |
| `client/middleware/core/request.ts`, `OpenAPI.ts`, `TokenService.ts` | Generic request helper injects the Procure JWT. | Use a single approved token strategy and avoid sending the wrong token type to APIs. | API requests carry correct audience token or exchanged Procure token. |
| `server/core/apis/user/` and `server/core/apis/__init__.py` | Current local password/magic-link routes; API blueprints registered centrally. | Add a narrowly scoped Entra token exchange endpoint if using the recommended bridge design. | Reject invalid claims; do not auto-create users. |
| `server/core/models/user/user.py` and a new identity-link model/migration | User identity is email/phone and numeric role; no Entra stable identifier found. | Add unique tenant/object ID mapping in a dedicated table or approved user columns. Prefer a mapping table if future identity providers/tenants may exist. | Existing users link only by reviewed mapping; duplicate/unmatched identities are denied. |
| `server/core/libs/jwt.py` | Issues and validates Procure HS256 tokens only. | Keep it for exchanged Procure tokens; modify only if the approved design validates Microsoft tokens directly. | Verify signature, issuer, audience, tenant, expiry, scope; role remains DB-derived. |
| Vendor auth routes and related client screens | Phone OTP routes share Procure JWT output. | No business-flow change; isolate employee Entra changes so vendor OTP code remains as-is. | Vendor send/verify, 15-minute expiry, invalid code, role 6 access all regression-tested. |

### 3.5 Account linking, fallback, and security

- Do not auto-link solely by email. Email may change or be duplicated across identity domains. Use stable tenant/object identity and an approved one-time mapping process.
- Preserve password and magic-link login during dual-login UAT. Remove employee routes only after signed UAT and separate approval.
- Define whether an Entra-disabled employee is denied immediately or retains an approved local fallback during UAT. Do not let fallback become an undocumented permanent bypass.
- Vendor OTP remains an independent flow and must not be redirected to Entra.
- Existing code logs the generated supplier OTP and logs vendor JWT values in one path; inspect and remove sensitive values from logs before UAT. The magic-link comments claim vendors are excluded, but the code should explicitly enforce that rule. Add attempt/rate limits and replay/expiry tests as security decisions.

### 3.6 Entra test matrix

| Case | Expected result |
|---|---|
| Allowed employee in configured tenant | Microsoft login succeeds, maps to an existing Procure user, correct current role loads. |
| Unknown/unmapped employee | Denied; no automatic Procure account creation. |
| Disabled Procure user | Denied even if Microsoft authentication succeeds. |
| Wrong tenant, audience, issuer, signature, expiry, or API scope | Backend rejects token. |
| Tampered role in browser/token claims | No privilege change; backend uses Procure role mapping. |
| Employee logout/session expiry | Both MSAL and Procure session behavior matches agreed logout policy. |
| Password and magic link during dual run | Existing employee fallback still works until transition approval. |
| Supplier OTP | Existing phone flow still works; no Entra dependency. |
| Protected API with wrong token type | Rejected; no silent cross-token acceptance. |
| Logging | No passwords, OTPs, access tokens, ID tokens, or Procure JWTs appear in application logs. |

## 4. Work Before Cloud Details Arrive

| Task | Owner | Can start now? | Completion evidence |
|---|---|---|---|
| Read-only inventory of login, roles, API guards, URLs, storage, scheduled routes, and outbound integrations | You / engineering | Yes | Source-backed inventory with UAT impact and owners. |
| Entra account-linking and fallback decision | You + Identity owner + business owner | Yes | Written decision: tenant, stable ID, eligible group, unmatched/disabled handling, no auto-provisioning unless approved. |
| Request Entra app-registration checklist | You + Identity owner | Yes | Tenant/app owner, scopes, redirect/logout URL process, test accounts, secure secret channel. |
| Database/schema snapshot assessment | You + DBA/data owner | Yes, read-only | PostgreSQL version, source Alembic revision/heads, extensions, roles, sizes, drift and approved snapshot plan. Do not run commands against production without approval. |
| UAT process/test matrix | QA + Procurement + Finance + user | Yes | Named tester, sanitized scenario, expected result, evidence path, sign-off. |
| Side-effect and data-sanitization map | You + integration/data owners | Yes | Synthetic/masked data rules, test recipients, external connector allowlist, scheduled-call inventory. |
| Git working-tree check | You | Yes, before any implementation edits | Record existing changes without reverting or overwriting them. |

No packages, migrations, tests, Azure commands, deployments, or state-changing commands were run for this plan.

## 5. Database Migration Plan

### 5.1 Facts and hazard

- Alembic obtains the database URL through Flask SQLAlchemy in `server/migrations/env.py`.
- Application startup runs Alembic before Gunicorn in `server/start.sh`.
- `backup_service.py` creates separate roles, schema, and data files using `pg_dumpall` and `pg_dump`; data-only dump excludes selected provider-managed schemas, not necessarily public lookup/seed tables or `alembic_version`.
- The current restore routine reads `PG_*`, enables extensions, then executes `DROP SCHEMA public CASCADE`, recreates it, restores roles, schema, and data. This can delete every table in whichever database those settings identify. Never invoke it against production; do not assume its backup/restore endpoint is a safe Azure migration utility.
- Backup uploads use fixed names under `backups/`, so a new run overwrites prior artifacts. The backup helper logs internal failures without returning a failure result, while the API can return HTTP 200. Verify backup artifact/checksum rather than trusting that response.

### 5.2 Required source assessment

Before snapshot, DBA/data owner must record source engine/version, extensions and schemas, role/grant needs, Alembic current revision and all repository heads, schema drift/manual objects, sizes/large tables, sequences, constraints, indexes, triggers/functions, encoding/collation/time zone, and approved PII/vendor-bank sanitization. Confirm the source stays available and receives no migration writes.

### 5.3 Resolve restore/migration order before execution

The intended “migrate empty target with Alembic, then restore data-only” sequence is **not safe as a blind pg_dump restore**:

- The dump can include `alembic_version`; importing it can falsify the target’s migration state.
- Initial migrations seed roles, sizes, classifications, and HSN rows; restoring those same rows can collide with primary/unique keys.
- Data captured from an older source schema may not fit a newer target schema without transformation.

Choose and rehearse one explicit method:

**Option A — source snapshot then forward migration:** restore a complete, compatible source snapshot into a disposable isolated target using an approved restore process; then apply the repository’s forward Alembic migrations once; validate changes. This best preserves a faithful source state but requires provider/role/schema compatibility review.

**Option B — empty target schema then controlled data load:** run Alembic to a chosen target revision; import only approved business data through a designed ETL/data-load process, explicitly handling `alembic_version`, migration seeds, identifiers, sequences, constraints, and transformation of old rows. Do not call an unfiltered data-only SQL dump “safe” without proving compatibility.

**Schema-only dump plus data-only dump:** do not restore schema after Alembic has already created it. Use schema dump for comparison/review or restore into a clean target only as part of a specifically chosen full-restore procedure.

### 5.4 Validation and rollback

- Snapshot and record source revision before work; snapshot Azure UAT before every rehearsal.
- Restore only into a database explicitly verified as product UAT; use separate database identities and target allowlists.
- Reconcile source/target table counts, key ranges, null/duplicate checks, financial totals, representative user/supplier/product/PR/MR/payment rows, foreign keys, indexes, sequences, extensions, and `alembic_version`.
- Validate dates/time zones, decimals/currency, Unicode, attachments and Blob references.
- Run application smoke tests after each rehearsal; record run ID, image revision, database revision, evidence, defects, and rollback result.
- Keep the old UAT target or approved snapshot until validation passes. No production migration/cutover in this phase.

## 6. Backend Migration Plan

| Work item | Repository evidence / likely path | Later work and verification |
|---|---|---|
| Serialize migrations | `server/start.sh` runs `flask db upgrade` on every startup. | Move to a single deployment migration job or equivalent serialization. Confirm app replicas do not run migrations concurrently; capture target revision. |
| PostgreSQL/TLS | `server/core/__init__.py` constructs URL from `PG_*`; no explicit SSL mode shown. | Cloud/DBA provide endpoint, TLS, networking, app identity and pool requirements. Verify TLS and wrong-database denial without exposing URL/password. |
| Environment/secrets | `load_dotenv(override=True)` in `server/core/__init__.py`; configuration uses env values. | Confirm production runtime environment precedence and that no `.env` is baked/mounted. Use approved secret references; never share values in chat or commit them. |
| Redis | `REDIS_URL` backs Flask cache and direct Redis client. | Configure UAT TLS/auth/availability; test magic-link/vendor OTP TTLs, cache invalidation, lock expiry, and Redis outage behavior. |
| Blob | `azure_blob.py` reads connection-string/account key at import; local file staging exists. | Set UAT account/container. Decide whether managed identity needs code change. Test upload/read/delete/SAS access, container restart, and permissions. |
| CORS/callbacks | `CORS(app)` is called without an explicit origin list in this file. | Restrict to approved UAT frontend origins; test preflight and denied origin. Cloud owner confirms domains/TLS. |
| Health/readiness | Root `/` in `server/core/server.py` returns basic ready/time/IP. | Define liveness vs readiness and dependency tests for DB/Redis/Blob. Avoid leaking IP or secret details. |
| Integration side effects | Email, SMS/WhatsApp, Tally/Vinculum, legacy Drive adapter, and cron-style endpoints exist. | Map every caller; route to sandbox or disable with explicit UAT config; allowlist egress; test idempotency/reconciliation. External schedules are not identified in repo. |
| Backup/restore | `.github/workflows/deploy.yml`, `backup.py`, `backup_service.py`. | Create verified Azure UAT backup/restore runbook, versioned artifact naming, checksums and success/failure propagation; isolate destructive restore. Do not reuse Render workflow. |
| Secrets in repository config | `docker-compose.yml` contains hard-coded credential/signing-secret-looking values. Values intentionally not reproduced. | Treat as potentially exposed; rotate if valid, remove from product image/config, use secret store. No secret value was opened or copied here. |

## 7. Frontend Migration Plan

- `client/Dockerfile` builds standalone Next.js with Node 20 and `npm run build`; it runs generated `server.js` in a second stage.
- `NEXT_PUBLIC_API_BASE_URL` is read in `client/middleware/core/OpenAPI.ts` and several direct-call pages. Next.js public environment variables are normally compiled into the browser bundle at build time. The Dockerfile contains no explicit API URL build argument. Decide whether to build a UAT-specific image or implement a reviewed runtime-config pattern; verify browser network requests never target production.
- Login UI is `client/components/login-form.tsx`; state and persistence are in `client/stores/authStore.ts`; request token injection is in `client/middleware/core/request.ts` and `TokenService.ts`. MSAL is absent from `client/package.json`. Add no packages until approved versions and Entra configuration are supplied.
- If implementing dual login, keep password and magic-link methods visible/available for agreed UAT users until Entra UAT approval. Preserve vendor routes and vendor portal behavior.
- Test redirect, callback, logout, refresh, expiry, role redirects, direct API calls, uploads, signed file links, and payment spreadsheet downloads on UAT domain.
- `client/next.config.js` ignores TypeScript and ESLint build errors. Establish a baseline and decision on whether UAT build must fail on new errors. A successful Docker build alone is not sufficient proof.
- Promote identical image digest between product environments; document frontend/backend compatibility and rollback image.

## 8. Storage, Integrations, and Scheduled Jobs

| Dependency | Repository evidence | UAT action / owner |
|---|---|---|
| Azure Blob | `server/core/libs/azure_blob.py`; legacy `one_drive.py` redirects to Blob. | Cloud owner supplies UAT account/container and private access model. Engineering tests all persistent file workflows; use test-only files. |
| Local temp files | Multiple APIs stage temporary files under `upload` or system temp; procurement report URL is served from backend. | Inventory permanent-vs-temporary files. Ensure durable business files go to UAT Blob; test generated temporary link during send and cleanup. |
| Azurite | Compose defines Azurite; backend service has no Azurite connection string. | Local-only emulator. Do not treat it as Azure UAT storage. |
| Tally/Vinculum | References in inventory, procurement, manufacturing, and sales-channel code. | Confirm exact UAT scope, company mapping, test credentials, posting/read-only capability, duplicate prevention and reconciliation. |
| Email/OTP/WhatsApp | `helpers.py`, `sms.py`, `openwa.py`, notification callers. | Use test endpoints/numbers or safely suppress sends. Confirm no live recipients receive UAT messages. |
| Google/legacy file integration | `google_drive.py`, `microsoft_graph_onedrive.py`, `one_drive.py`. | Determine which code paths still use each provider; supply sandbox identity only if required. |
| Cron-style endpoints | Examples under planner, product, reports, tickets, invoice processing. | Repo does not define external schedules. Cloud/ops owner must list callers, auth, frequency, target and UAT-safe effects. |

## 9. UAT and Defect Plan

**Entry criteria:** isolated product UAT resources; no production credentials/endpoints; approved source snapshot/masking; successful migration/restore rehearsal; Entra test registration; vendor OTP test setup; test-only integrations; fixed build/image revisions; named business testers and acceptance rules.

**Test suites:**

1. Employee authentication: password and magic-link fallback; Entra success; unknown/disabled user; wrong tenant/audience/issuer/signature/scope; expiry/refresh; logout; role guard; no token leakage.
2. Supplier authentication: valid/invalid/expired OTP, resend/attempt behavior, and supplier portal access unchanged.
3. API authorization: every representative role and negative role; direct API call, not only hidden UI navigation.
4. Procurement regression: purchase request, review/approval, request for quotation, material requisition, purchase order, upload, and email notices using synthetic data.
5. Payment regression: upload preview/confirm, review, approval, bank-file generation with dummy bank data, Under Process/Closed transitions; ensure no real bank transfer or vendor notification.
6. Database/data: migration state, row/key/sequence checks, amounts/dates, master records, representative workflows, rejected/duplicate rows and rollback.
7. Files/integrations: Blob permissions, uploads/downloads, SAS expiry, local-temp behavior, OCR/large files, safe email/OTP, test Tally/Vinculum, integration failure/retry.
8. Operations/security: container restart, replica scale/redeploy, readiness, logs redacted, TLS, CORS, secret isolation, backup and disposable-target restore, monitoring/alerts.

No automated application test runner was found. Until one is approved and implemented, use a controlled manual/API regression pack and record tester, UAT company, scenario, build digest, result, evidence, defect, severity, owner and retest. Do not claim tests passed before execution.

**Exit criteria:** business workflow owners sign UAT; critical/high defects resolved or explicitly accepted by accountable owner; regression passes; migration and restore evidence approved; Entra and vendor auth pass; outbound integrations are controlled; runbooks/support/rollback are ready. This is UAT approval only, not production cutover approval.

## 10. Provisional 20-Day Sequence

| Days | Work | Owner / dependency |
|---|---|---|
| 1–2 | Read-only repo/config and auth inventory; source DB snapshot/version/extensions/Alembic assessment; Entra and cloud info requests; integration/job inventory; UAT case draft; business identity mapping and fallback decisions. | You coordinate; Identity, DBA, QA, business owners provide decisions. No credentials required. |
| 3–4 | Entra flow decision and account-mapping design; test matrix; database restore-order decision; synthetic/masked data plan; map direct API URLs, CORS, callbacks and external effects. | You + Identity + DBA + QA. Obtain app registration owner and redirect process. |
| 5–6 | Cloud Engineer hands off isolated UAT endpoint/resource details; verify network, TLS, Key Vault refs, PostgreSQL, Redis, Blob, logging, outbound sandbox allowlists; deploy smoke image. | Cloud Engineer provisions; you verify no production connectivity. Schedule depends on actual delivery. |
| 5–9 | Parallel product UAT setup, one-time Alembic job design, frontend UAT API build, Entra exchange/MSAL implementation, safe Redis/Blob config, external sandbox wiring. | Engineering + Cloud + Identity. Blocked on registrations/endpoints. Keep existing employee auth and vendor OTP. |
| 8–12 | Source snapshot/masking, target restore/migration rehearsal, schema/data reconciliation, business smoke flows, backup proof. | DBA + engineering + data owner. Only explicitly named disposable target. |
| 11–14 | End-to-end UAT rehearsal; fix environment/auth/data issues; test container restart, file access, CORS and external-effect controls. | QA + engineering + business testers. |
| 15–18 | Formal business UAT and daily defect triage/retest. Freeze candidate except approved fixes. | Business owners + QA + engineering. |
| 19–20 | Full regression, security/access review, backup/restore evidence, runbook, support ownership, UAT sign-off. | Product owner/CDO delegate and accountable business owners. No production cutover. |

**Critical path:** Entra tenant/app-registration decisions and Azure endpoint availability → API audience/redirect configuration → implementation → test account and role mapping → UAT. Database source facts and restore strategy are a second critical path. If either slips, defer nonessential connectors only by business approval; do not skip auth, data integrity, isolation, restore or acceptance testing. Dates are provisional until named owners confirm capacity.

## 11. Azure and Entra Handoff Checklist

### Cloud Engineer
- Azure subscription/resource group, region and target container service decision.
- UAT domains, ingress, DNS/TLS, network/private endpoints, egress/allowlists.
- Container registry, image promotion, deployment identity, app settings/secret references, Key Vault/managed identity approach.
- PostgreSQL version, endpoint/database, TLS, networking, app vs migration identities, backup/PITR/restore process.
- Redis endpoint, TLS/auth/network and failure behavior.
- Blob account/container, identity/access, retention, private access and signed-link policy.
- Logs, metrics, alerts, liveness/readiness behavior, scheduled-job caller list.

### Entra/Identity Owner
- Tenant and allowed account population; app registration owner.
- SPA and API registration strategy; client/application IDs, audience, scopes/app roles, consent.
- Exact local and UAT callback/logout URLs; test accounts and groups.
- Claims/group-overage policy; stable identity claim; disabled/unmatched user behavior.
- Conditional access, token/session lifetime, logout/revocation expectation.
- Secure secret delivery channel; no secret in `.env` committed, chat, ticket, or browser bundle.

### Database/Data Owner and UAT Owners
- Source engine/version, DB size, extensions, current Alembic revision/all heads, roles/grants, schema drift, sequences and approved snapshot timestamp.
- PII/vendor-bank masking approval and documented reconciliation criteria.
- Business tester names, process acceptance, external sandbox accounts, dummy payment sheet, test supplier phones, sign-off authority and UAT defect thresholds.

## 12. Risks, Assumptions, Decisions

| Item | Status | Owner / safe confirmation |
|---|---|---|
| Azure services/region/domain/network | Unverified | Cloud Engineer handoff. |
| Entra tenant, registrations, scopes, callbacks | Unverified | Identity owner. |
| Production database version, extensions, current Alembic head, drift, data size | Unverified | DBA read-only inventory. |
| Backup is valid and restorable | Unverified; current helper has weak failure propagation | Prove artifact and restore to disposable target. Do not use destructive restore route on production. |
| Restore-after-Alembic data plan | Decision required | DBA/design owner; address seeded rows and `alembic_version`. |
| Existing external cron callers and schedule | Unverified | Operations/cloud owner inventory. |
| Test suites | No dedicated suite/config found in repo search | QA to define manual/API pack; engineering decide automation. |
| Current environment values and credentials | Not inspected | Confirm via secret manager without printing values. |
| Git working-tree state | Not inspected per user instruction | Before future implementation, inspect and preserve changes. |
| Hard-coded Compose credentials/signing-secret-looking values | Risk identified; not reproduced | Treat as exposed if valid; rotate and use secret store before any product image use. |
| Render/Vercel current endpoints vs Azure UAT | Mismatch risk; live configuration unverified | Confirm source of truth and ensure product pipeline cannot target production. |
| Company/legal/production cutover | Explicitly out of scope | Separate later decision, migration plan and signed cutover approval. |

## 13. Implementation Checklist (Dependency Order)

### Before Azure details
- [ ] Record source commit and dependency inventory; inspect local environment without printing secrets.
- [ ] Obtain read-only source PostgreSQL version/extensions/current Alembic revision/head list/drift report.
- [ ] Obtain Entra tenant/app owner, account-linking policy, API audience/scopes, callback plan and test identities.
- [ ] Agree employee dual-login/fallback and vendor OTP regression requirements.
- [ ] Identify all direct API URLs, redirects, upload/file endpoints, cron callers, outbound messages and integrations.
- [ ] Define synthetic/masked UAT data, external-side-effect suppression and business sign-off criteria.

### After isolated Azure UAT resources arrive
- [ ] Verify product UAT identity, network, database, Redis, Blob, secrets and egress are separate from production.
- [ ] Build and deploy product images to UAT only; prove client API URL resolves to UAT.
- [ ] Implement one-shot serialized database migration/release job.
- [ ] Approve and rehearse one database migration/restore method; reconcile schema, data, keys, sequences and app revision.
- [ ] Implement Entra sign-in with stable user mapping and backend validation; preserve password/magic-link login during UAT.
- [ ] Verify existing Procure roles and all protected APIs; supplier OTP stays unchanged.
- [ ] Test Blob/file paths, Redis use cases, email/OTP, external integrations and scheduled endpoints in test mode.
- [ ] Run complete UAT/regression matrix; log evidence and defects; retest fixes.
- [ ] Obtain named business UAT approval, operational handover and UAT rollback rehearsal.
- [ ] Keep production running unchanged. Do not cut over HDC under this plan.
