# UAT continuous deployment

Workflow: `.github/workflows/deploy-uat.yml`.
Branch: `staging`. GitHub environment: `uat`.

## Azure targets

| Setting | Value |
| --- | --- |
| Resource group | rg-procure-uat-01 |
| Backend app | ca-procure-api-uat |
| Frontend app | ca-procure-web-uat |

These app names come from the handover and user-provided frontend inventory;
confirm the actual names in Azure before publishing. The Production backend was
renamed to a `-v2` resource; no equivalent UAT rename has been confirmed. If needed,
change BACKEND_APP or FRONTEND_APP in the workflow's env block.

## Setup

1. In repository Settings > Environments create `uat`. Under deployment branches
   and tags allow only the branch `staging`.
2. In Azure Entra ID > App registrations create `app-procure-github-uat`, using
   single-tenant accounts and no redirect URI. Add a GitHub federated credential
   for the same organization/repository as Production, entity Environment,
   environment name `uat`, credential name `github-uat`. Match the repository's
   OIDC subject format, including its organization/repository IDs when required.
   Do not create a client secret or reuse the Production deployment identity.
3. Grant this identity deployment access to `rg-procure-uat-01` only. Contributor
   on that resource group provides the required operations; a reviewed narrower
   deployment role can be used. No Production/shared Front Door write access is
   needed for these image updates.
4. Add all six entries below under Settings > Environments > uat > Environment
   secrets (not variables).
5. Configure GHCR pull access in both UAT Container Apps. Separate UAT packages
   are used, with UAT-specific tags. For private images, use an authorized GitHub
   account's classic PAT with read:packages for registry pulls. The workflow uses
   its automatic GITHUB_TOKEN to publish.
6. Configure UAT runtime environment values and Key Vault references. Verify that
   PostgreSQL, Redis, Blob, Entra callbacks, email/OTP recipients and Tally/integration
   destinations are UAT-specific. Workflow secrets below do not configure the
   backend application's database or integrations. Use Single revision mode for
   both apps. Backend target port is normally 8000; frontend is normally 3000;
   verify their actual process configuration.
7. Commit only the UAT workflow and this guide to `staging` after setup. This
   triggers deployment. A manual workflow run also requires the `staging` ref.
   GitHub's Run workflow button may require the workflow to exist on the default
   branch; a qualifying push to `staging` is the initial trigger.

## GitHub environment secrets

| Name | Value |
| --- | --- |
| AZURE_CLIENT_ID | Application (client) ID of app-procure-github-uat |
| AZURE_TENANT_ID | Directory (tenant) ID; may match Production's tenant |
| AZURE_SUBSCRIPTION_ID | Subscription containing rg-procure-uat-01; may match Production |
| AZURE_API_BASE_URL | Full UAT API base URL in the format expected by the frontend |
| UAT_API_HEALTH_URL | Full UAT backend HTTPS health URL ending in /healthz |
| UAT_WEB_HEALTH_URL | Full UAT frontend HTTPS login-page URL, such as /auth/login |

The workflow reads these from secrets.*, not vars.*. The frontend API URL is
embedded into its image at build time and remains public in the browser bundle.
Health URLs must be accessible from the GitHub runner without credentials and
return successful HTTP responses. Do not enter Production URLs in this environment.

## Release behavior

Both frontend and backend builds must succeed before deployment starts. Images
are published to ghcr.io/rcbpl/procure-frontend-uat and procure-backend-uat (for a repository
owned by RCBPL) with tags uat-<commit>-<run-id>-<attempt>. No latest tag is overwritten.
Backend is deployed and checked before frontend. The workflow records prior image
addresses for manual rollback. A frontend failure can leave the new backend live;
there is no automatic rollback. The health endpoint checks liveness only, so also
test login, permissions and UAT business flows after deployment.

As requested, no backup operations or database migrations are part of the workflow.
Image builds are not a substitute for required lint, type and backend-test checks
on PRs. Routine promotion is dev -> reviewed PR -> staging -> reviewed PR -> main.
