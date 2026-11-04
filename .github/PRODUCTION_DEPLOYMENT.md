# Production deployment

`workflows/deploy.yml` runs on relevant pushes to `main` and manual dispatch from
`main`. Both images must build before either existing Container App is updated.
The backend is updated and checked first, then the frontend. No database
migrations or backup operations run here.

## GitHub environment: prod

Restrict deployment branches to `main`. Configure these under Settings > Environments > prod > Environment secrets:

| Name | Value |
| --- | --- |
| AZURE_CLIENT_ID | Client ID of the Production deployment app registration |
| AZURE_TENANT_ID | Entra tenant ID |
| AZURE_SUBSCRIPTION_ID | Production subscription ID |
| AZURE_API_BASE_URL | Existing Production API base URL expected by the frontend |
| PROD_API_HEALTH_URL | Full HTTPS URL of the Production backend `/healthz` endpoint |
| PROD_WEB_HEALTH_URL | Full HTTPS URL of an accessible Production page, such as the login page |

All six settings are read from GitHub environment secrets; environment variables
are not used. Do not supply database passwords to GitHub. No backup API key is
needed. The frontend API URL is still public in the compiled browser bundle, even
though it is stored as a GitHub secret.

Configure GitHub OIDC federation for this repository's `prod` environment. The
deployment identity needs permissions to update the two Container Apps.
Contributor on `rg-procure-prod-01`
provides those operations; a reviewed narrower role is preferable when available.
Both Container Apps must already be able to pull the private GHCR packages.

## Backup scope

As requested on 2026-11-04, this workflow does not create, validate or wait for a
database backup. Production uses Burstable compute, which does not support native
on-demand backups. Existing Azure automatic backups and the application's backup
API/scheduled callers are unchanged. There is no deployment-time backup gate.
Image rollback does not restore database data; schema changes remain a separately
reviewed operation with their own recovery plan.

## First run and verification

Finish environment settings, OIDC, RBAC and GHCR pull access before
merging this workflow to `main`: merging enables automatic Production deployment.
Use Single revision mode for both existing apps. The health URLs must be reachable
from the GitHub runner without credentials, return successful HTTP responses, and
must not point to UAT. The API `/healthz` check confirms liveness, not database or
integration readiness. Perform login and business smoke checks after the release.

The workflow records previous images in its summary before updates. If the
backend update or check fails, frontend deployment stops. If the frontend fails,
the new backend may already be live. Review revisions and restore prior image(s)
or traffic explicitly; the workflow does not automatically roll back. Use
backward-compatible changes, and deploy schema changes as a separately reviewed
release operation.

This is image build/deploy automation, not a full PR quality gate. The current
frontend configuration ignores lint/type errors during builds; configure separate
required lint, type and backend-test checks for PRs.
