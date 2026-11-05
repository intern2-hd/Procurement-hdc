# Production deployment checklist

Updated 2026-11-05. Full procedure: [CI/CD deployment guide](../Documentation/14-CI-CD-Deployment-Guide.md).
Credential renewal: [expiry and secret rotation](../Documentation/15-Expiry-and-Secret-Rotation.md).

- Branch `main`; GitHub environment `prod`; workflow `.github/workflows/deploy.yml`.
- Resource group `rg-procure-prod-01`.
- Backend **ca-procure-api-prod-v2**; frontend **ca-procure-web-prod**.
- Packages: `ghcr.io/rcbpl/procure-backend` and `ghcr.io/rcbpl/procure-frontend`.
- Image tags: `prod-<commit>-<run-id>-<attempt>`.
- Environment secrets: AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID,
  AZURE_API_BASE_URL, PROD_API_HEALTH_URL, PROD_WEB_HEALTH_URL.
- Deployment OIDC app: `app-procure-github-prod`; runtime identity:
  `id-procure-prod-01`; vault: `kv-procure-prod-01`.
- Configure branch restrictions, Azure role assignments and registry pulls first.
- Both builds must pass, then backend is deployed/checked, then frontend.
- No backup steps or schema migrations; no automatic rollback. Production is
  Burstable and cannot create native on-demand backups.
- Record previous/new images, verify revisions and run application smoke checks.

Documentation is available on all branches; the deployment workflow itself is
verified on `main`. Documentation-only pushes do not trigger this workflow.
