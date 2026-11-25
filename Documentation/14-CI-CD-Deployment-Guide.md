# CI/CD deployment and upgrade guide

Updated: 2026-11-05. Repository: `RCBPL/procure-hdc`.
Evidence: deployed-workflow source on `main` and `staging`, Dockerfiles, application
configuration, and the resource names supplied by the application owner. Live Azure
roles, endpoints, expiration dates and successful release outcomes must be checked
in their respective portals. Workflow presence is not proof of deployment success.

This is the current deployment runbook. Vercel/Render/Supabase instructions in older
reports describe the previous hosting arrangement. Use the environment's current
Azure configuration for operational changes.

## 1. Branches, workflows and resources

| Setting | Production | UAT | Development |
| --- | --- | --- | --- |
| Branch | `main` | `staging` (not `stage`) | `dev` |
| GitHub environment | `prod` | `uat` | Not provisioned/confirmed |
| Workflow | `.github/workflows/deploy.yml` | `.github/workflows/deploy-uat.yml` | No Azure deployment workflow configured |
| Resource group | `rg-procure-prod-01` | `rg-procure-uat-01` | Not confirmed |
| Backend app | `ca-procure-api-prod-v2` | `ca-procure-api-uat` | Not confirmed |
| Frontend app | `ca-procure-web-prod` | `ca-procure-web-uat` | Not confirmed |
| Runtime identity | `id-procure-prod-01` | `id-procure-uat-01` | Not confirmed |
| Key Vault | `kv-procure-prod-01` | `kv-procure-uat-01` | Not confirmed |
| Backend GHCR package | `ghcr.io/rcbpl/procure-backend` | `ghcr.io/rcbpl/procure-backend-uat` | Not configured |
| Frontend GHCR package | `ghcr.io/rcbpl/procure-frontend` | `ghcr.io/rcbpl/procure-frontend-uat` | Not configured |
| Image tag | `prod-<commit>-<run-id>-<attempt>` | `uat-<commit>-<run-id>-<attempt>` | Not configured |

The handover names PostgreSQL `psql-procure-prod-01` / `psql-procure-uat-01` and
Redis `redis-procure-prod-01` / `redis-procure-uat-01`. Check actual Azure names,
service type and endpoints before generating connection strings. Front Door is
shared (`afd-procure-prod-01`); ordinary image releases do not change its routes.
Frontend domains, API domains, storage names and actual credential values are
environment configuration, not fixed examples in this guide.

Documentation is synchronized across the three branches. Application code and
workflow files are promoted separately; documentation synchronization does not
mean all branches contain all workflows. The existing `publish-frontend.yml` and
`publish-backend.yml` target `feature/entra-access-requests` and publish images only.
They are not the `dev`, UAT or Production deployment pipeline.

## 2. Release behavior

For a qualifying push: build frontend and backend -> publish both images -> sign
in to Azure -> record previous images -> update backend -> verify backend revision
and endpoint -> update frontend -> verify frontend revision and endpoint.

Both builds must pass before either app update starts. The workflows use separate
concurrency groups per environment and do not cancel an ongoing deployment. They
retain existing runtime settings when updating the image. Health URLs must be
reachable from the runner. `/healthz` proves process liveness, not database, Redis,
email or business readiness. Run login and business smoke tests after deployment.

Push filters cover `client/**`, `server/**`, and that deployment workflow's own
file. Documentation-only changes do not trigger these deployments. Manual dispatch
exists but requires the matching branch; the GitHub Run workflow button normally
requires the workflow to be present on the default branch. Select `staging` for UAT
when dispatching; the default `main` ref is deliberately excluded from UAT builds.

No backup creation, backup validation, schema migration or automatic rollback is
part of either workflow, by owner instruction. Existing Azure automatic backups
remain separate. Production uses Burstable compute and cannot take native
on-demand backups. Do not add that unsupported step back into the workflow.

## 3. One-time GitHub environment configuration

Repository Settings -> Environments: create `prod` and `uat`; restrict deployment
branches to `main` and `staging`, respectively. Configure every item below under
**Environment secrets**, not Variables. `secrets.*` expressions are required.

| GitHub secret | `prod` value | `uat` value |
| --- | --- | --- |
| `AZURE_CLIENT_ID` | Application/client ID of `app-procure-github-prod` | Client ID of `app-procure-github-uat` |
| `AZURE_TENANT_ID` | Entra directory ID | Directory ID; may equal Production |
| `AZURE_SUBSCRIPTION_ID` | Subscription containing Production | Subscription containing UAT; may equal Production |
| `AZURE_API_BASE_URL` | Current Production API base URL | Current UAT API base URL |
| `PROD_API_HEALTH_URL` | Full HTTPS backend `/healthz` URL | Not used |
| `PROD_WEB_HEALTH_URL` | Full HTTPS login-page URL, usually `/auth/login` | Not used |
| `UAT_API_HEALTH_URL` | Not used | Full HTTPS backend `/healthz` URL |
| `UAT_WEB_HEALTH_URL` | Not used | Full HTTPS frontend login-page URL |

The Azure IDs are identifiers, not passwords; they are stored as GitHub secrets
to follow the chosen repository convention. The API URL remains public in the
compiled browser bundle. `GITHUB_TOKEN` is supplied automatically to workflow jobs
and does not need a manually maintained secret.

The frontend Dockerfile requires `NEXT_PUBLIC_API_BASE_URL` at build time, supplied
from `AZURE_API_BASE_URL`. Changing an Azure frontend runtime setting alone does
not change an already-built browser bundle. Rebuild with the environment's URL.
The current release process rebuilds for each environment; it does not promote
the identical frontend image digest from UAT to Production.

## 4. Azure deployment identities and OIDC

Create single-tenant app registrations `app-procure-github-prod` and
`app-procure-github-uat` under Entra ID -> App registrations. No redirect URI or
client password is needed for this GitHub deployment identity.

In Certificates & secrets -> Federated credentials, choose GitHub Actions:
organization `RCBPL`, repository `procure-hdc`, entity **Environment**, name `prod`
or `uat`. Use the same actual repository ID on both. The organization ID supplied
by GitHub is `330894405`. Retrieve IDs from GitHub metadata; do not use `node_id`.
The issuer is `https://token.actions.githubusercontent.com`; the default audience
is `api://AzureADTokenExchange`. Match the exact OIDC subject format used by the
repository, including immutable owner/repository IDs when applicable.

Assign deployment permissions to each app registration's service principal at
its own resource group. Contributor at that scope is the initial setup; an
administrator can replace it with a reviewed narrower role. No subscription-wide
role or Production access is needed for the UAT deployment identity. OIDC jobs
require `id-token: write`. Changing GitHub environment/owner/repository names can
require federation updates even when all saved Azure IDs are correct.

Application runtime identities (`id-procure-*-01`) are separate from these GitHub
deployment identities. Employee SSO (`ENTRACLIENTID`/`ENTRACLIENTSECRET`) is also a
different integration. Do not substitute one identity for another.

## 5. GHCR image access

Actions publish using `GITHUB_TOKEN` with `packages: write`. If an existing package
denies publishing, check its repository association and Manage Actions access.

Azure pulls private images using registry credentials configured on each app.
Use a GitHub account with access to the relevant packages and a classic PAT with
`read:packages`, organization SSO authorized if required. Enter the PAT owner's
personal username, not the organization name. OIDC Azure login does not grant
GHCR package access. Keep token values out of commands saved in history.

Example: Azure Cloud Shell **Bash**, after selecting the appropriate subscription:

```bash
read -r -p "GitHub username: " GHCR_USERNAME
read -r -s -p "GHCR read token: " GHCR_TOKEN
echo
for APP in ca-procure-api-uat ca-procure-web-uat; do
  az containerapp registry set -g rg-procure-uat-01 -n "$APP" \
    --server ghcr.io --username "$GHCR_USERNAME" --password "$GHCR_TOKEN" \
    --output none || break
done
unset GHCR_TOKEN GHCR_USERNAME
```

For Production, select its subscription and use the Production resource group and
`ca-procure-api-prod-v2` / `ca-procure-web-prod`. Once configured, changing image
versions does not require re-pasting registry credentials. Follow the
[expiry and rotation guide](15-Expiry-and-Secret-Rotation.md) before the PAT expires.

## 6. Runtime configuration: three different locations

| Location | Purpose | Example |
| --- | --- | --- |
| GitHub environment secret | Workflow build/deployment settings | `UAT_API_HEALTH_URL` |
| Azure Key Vault secret | Application credential/configuration value | `PGPASSWORD` |
| Container App secret and env binding | Reference read by the running container | `PGPASSWORD=secretref:pg-password` |

The full path is Key Vault -> Container App secret alias -> container environment
variable. Creating a vault value does not automatically create the alias or env
binding. Configuring any of these in Azure does not populate GitHub secrets.

Attach the environment's runtime managed identity to its backend. Grant that
identity **Key Vault Secrets User** on the corresponding vault. A user able to edit
secrets may still lack `Microsoft.Authorization/roleAssignments/write`; ask an
access administrator to make the assignment. Key Vault Secrets Officer does not
itself grant permission to assign roles. Do not grant the application broad roles
to work around a missing reader assignment.

Example reference syntax (PowerShell; identifiers/URLs only):

```powershell
$identityId = az identity show -g rg-procure-uat-01 -n id-procure-uat-01 --query id -o tsv
az containerapp secret set -g rg-procure-uat-01 -n ca-procure-api-uat `
  --secrets "pg-host=keyvaultref:https://kv-procure-uat-01.vault.azure.net/secrets/PGHOST,identityref:$identityId" `
  --output none
```

That example uses a versionless URI. An existing reference containing a version
stays pinned to that version; rotation must update the reference deliberately.
See the rotation guide before choosing automatic refresh versus pinned rollout.

Production metadata reported these application aliases; verify current bindings
before bulk changes. The generated `reg-pswd-...` entry is registry-related and
has no supplied application-vault mapping. Do not copy it from Production to UAT.

| Container App alias | Key Vault / environment name |
| --- | --- |
| `api-key` | `APIKEY` |
| `azure-blob-base-url` | `AZUREBLOBBASEURL` |
| `azure-storage-account-name` | `AZURESTORAGEACCOUNTNAME` |
| `azure-storage-connection-string` | `AZURESTORAGECONNECTIONSTRING` |
| `azure-storage-container-name` | `AZURESTORAGECONTAINERNAME` |
| `db-variant` | `DBVARIANT` |
| `entra-client-id` | `ENTRACLIENTID` |
| `entra-client-secret` | `ENTRACLIENTSECRET` |
| `entra-frontend-callback-url` | `ENTRAFRONTENDCALLBACKURL` |
| `entra-redirect-uri` | `ENTRAREDIRECTURI` |
| `entra-tenant-id` | `ENTRATENANTID` |
| `flask-env` | `FLASKENV` |
| `flask-secret-key` | `FLASKSECRETKEY` |
| `mail-default-sender` | `MAILDEFAULTSENDER` |
| `mail-password` | `MAILPASSWORD` |
| `mail-permanent-recipient` | `MAILPERMANENTRECIPIENT` |
| `mail-port` | `MAILPORT` |
| `mail-username` | `MAILUSERNAME` |
| `openwa-api-key` | `OPENWAAPIKEY` |
| `openwa-base-url` | `OPENWABASEURL` |
| `openwa-session-id` | `OPENWASESSIONID` |
| `outbound-api-key` | `OUTBOUNDAPIKEY` |
| `pg-database` | `PGDATABASE` |
| `pg-host` | `PGHOST` |
| `pg-password` | `PGPASSWORD` |
| `pg-port` | `PGPORT` |
| `pg-user` | `PGUSER` |
| `redisurl` | `REDISURL` |
| `tally-db-host` | `TALLYDBHOST` |
| `tally-db-name` | `TALLYDBNAME` |
| `tally-db-password` | `TALLYDBPASSWORD` |
| `tally-db-port` | `TALLYDBPORT` |
| `tally-db-user` | `TALLYDBUSER` |
| `upload-folder` | `UPLOADFOLDER` |
| `vinculum-api-key` | `VINCULUMAPIKEY` |

`MAILRECIPIENT` was supplied in the UAT vault inventory but absent from the reported
Production alias list. Do not require an existing Production alias to configure
it; if needed, explicitly create UAT alias `mail-recipient` and bind that env var.
UAT role assignment and completion of all secret mappings were not independently
verified during this documentation update.

Use UAT database/Redis/storage, Entra callbacks, test email/OTP and accounting
destinations. Keep the deployed Flask runtime mode as required by the application;
`FLASKENV=production` does not mean the app must use Production data. Redis URLs
must match the actual service: the owner supplied a Managed Redis UAT endpoint on
TLS port 10000; do not assume the old Basic-cache port. Percent-encode only the
raw password portion (for example `+`, `/`, `=`), once, before building `REDISURL`.
Never use an online encoder for credentials.

## 7. Upgrade and developer review procedure

1. Implement on a developer/feature branch; raise a PR to `dev` and obtain an
   independent review. Keep PRs small and document database/configuration changes.
2. Run relevant local tests, type/lint checks and Docker builds. Use test data.
3. Promote by reviewed PR `dev` -> `staging`. Confirm the UAT secrets and runtime
   configuration are ready before merge; qualifying merges deploy automatically.
4. Verify the UAT workflow, new revision, correct API host, employee login, vendor
   OTP, access boundaries and affected business journey. Record run link, image
   tag, tester and findings. Do not infer UAT success from an image publication.
5. Promote the tested changes by reviewed PR `staging` -> `main`, with UAT evidence
   and any separate schema/recovery procedure. Confirm Production secrets first.
6. Watch Production Actions, verify both revisions and perform smoke tests. Record
   release commit/run, previous/new images and any incidents.
7. Reconcile approved hotfixes back through development/UAT; avoid long-lived code
   divergence. Do not automatically merge branches as part of doc synchronization.

Recommended branch rules: require PRs, one independent reviewer, resolved comments,
fresh approval after changes, and required status checks once implemented. Review
workflow/authentication changes carefully. These are recommendations, not evidence
that rules or tests have already been enabled. Current frontend builds ignore
lint/type errors; a green container build is not a complete quality gate.

## 8. Rollback and recovery

The workflow summary records prior image addresses. On failure, note which app was
already updated. The backend can be live even if frontend deployment later fails.
Select a known-good revision and restore traffic, or update the affected app to
its previously recorded image and verify readiness. Preserve old package versions
needed for rollback; do not move a generic latest tag and assume Azure will react.

Image rollback leaves database changes and app-level secrets untouched. Database
migrations are reviewed/rehearsed separately and are not run at replica startup.
Do not run a generic downgrade on Production without a reviewed recovery plan.
Azure database restore creates a new server; reconnecting applications is an
explicit recovery operation. A backup of PostgreSQL does not protect Blob files,
registry credentials, domains or application settings.

## 9. Troubleshooting

| Symptom | Check / resolution |
| --- | --- |
| Missing `API_HEALTH_URL` in UAT build | Add `UAT_API_HEALTH_URL` under **uat -> Environment secrets**. Also add `UAT_WEB_HEALTH_URL`. Internal `API_HEALTH_URL` is not the GitHub secret name. Azure Key Vault settings do not fix this. |
| Both builds fail the same configuration check | Both jobs validate all six environment settings before building; fix the environment once and rerun all jobs. |
| Empty value despite a saved setting | Exact spelling, `uat` vs `prod`, Secrets vs Variables, and repository-level overrides. Never print the secret to debug. |
| ResourceNotFound | Check subscription, resource group and exact app name. Production backend is `ca-procure-api-prod-v2`. The extension behavior warning is not the missing-resource error. |
| Azure OIDC login fails | Check client/tenant/subscription IDs, federation issuer/audience/subject, repository IDs, environment name and token permission. |
| `roleAssignments/write` denied | An access administrator grants the UAT runtime identity Key Vault Secrets User on the UAT vault. The caller's existing secret-edit permission is insufficient. |
| Identity already assigned warning | Usually harmless; do not regenerate the identity to resolve it. |
| Key Vault reference cannot resolve | Correct URI/version, enabled secret, runtime identity, vault reader role, propagation, network/firewall reachability. |
| Missing MAILRECIPIENT during clone | It was not in the reported Production secret list. Add an explicit UAT mapping only if needed; do not continue a partially failed pasted script. |
| Image pull unauthorized | Check package name/access, PAT expiration, PAT owner username, SSO, and credentials on both apps. |
| UAT frontend calls Production | Rebuild the UAT frontend with the UAT `AZURE_API_BASE_URL`; runtime changes cannot rewrite the existing bundle. |
| Revision not ready / health check fails | Check actual listening port (normally API 8000, web 3000), startup logs, probes, runtime config, networking and health URL. |
| Unsupported on-demand backup | Production is Burstable; current workflows deliberately contain no backup step. |
| Old run repeats an already-fixed workflow error | A rerun uses the old commit's workflow. Open the new run for a workflow-code fix; saved environment-secret fixes can be tested by rerunning the same run. |

Run PowerShell automation as a complete `.ps1` file or complete `& { ... }` block.
An error in one independently pasted command does not prevent a later pasted
command from executing. Stop after an error and rerun the corrected complete unit.

## 10. Maintenance and source references

Update this guide and the [expiry register](15-Expiry-and-Secret-Rotation.md) whenever
resource names, branches, environment settings, package names or credentials change.
Actual expiration dates are not known from source and must be inventoried.

- [Azure Container Apps and GitHub Actions](https://learn.microsoft.com/en-us/azure/container-apps/github-actions)
- [GitHub deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [Azure OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-azure)
- [Immutable subjects](https://learn.microsoft.com/en-us/entra/workload-id/workload-identities-github-immutable-subjects)
- [Container App secrets](https://learn.microsoft.com/en-us/azure/container-apps/manage-secrets)
- [Key Vault role assignments](https://learn.microsoft.com/en-us/azure/key-vault/general/rbac-guide)
- [PostgreSQL backup/recovery](https://learn.microsoft.com/en-us/azure/postgresql/backup-restore/concepts-backup-restore)
