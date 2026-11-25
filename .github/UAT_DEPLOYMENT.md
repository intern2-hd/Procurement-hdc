# UAT deployment checklist

Updated 2026-11-05. Full procedure: [CI/CD deployment guide](../Documentation/14-CI-CD-Deployment-Guide.md).
Credential renewal: [expiry and secret rotation](../Documentation/15-Expiry-and-Secret-Rotation.md).

- Branch **staging**; GitHub environment **uat**; workflow `.github/workflows/deploy-uat.yml`.
- Resource group `rg-procure-uat-01`.
- Backend `ca-procure-api-uat`; frontend `ca-procure-web-uat`; confirm actual Azure names.
- Separate packages: `ghcr.io/rcbpl/procure-backend-uat` and
  `ghcr.io/rcbpl/procure-frontend-uat`; tags `uat-<commit>-<run-id>-<attempt>`.
- Environment secrets: AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID,
  AZURE_API_BASE_URL, **UAT_API_HEALTH_URL**, **UAT_WEB_HEALTH_URL**.
- Missing internal API_HEALTH_URL means UAT_API_HEALTH_URL was not resolved from
  GitHub's uat environment secrets; Azure Key Vault values do not populate it.
- Deployment OIDC app `app-procure-github-uat`; runtime identity `id-procure-uat-01`;
  vault `kv-procure-uat-01`. Assign the runtime identity Key Vault Secrets User on
  that vault. An access administrator must handle roleAssignments/write if denied.
- Set UAT data/integration destinations, Key Vault references and env bindings;
  configure private GHCR access in both apps. Do not copy Production destinations.
- Both builds must pass before backend then frontend deployment/checks.
- No backup steps, schema migrations or automatic rollback. Record release evidence.

Documentation is available on all branches; the UAT workflow itself is verified on
`staging`. A successful live UAT deployment was not confirmed in this documentation
update. Documentation-only pushes do not trigger the image deployment workflow.
