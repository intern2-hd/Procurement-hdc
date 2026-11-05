# Expiry, renewal and secret rotation

Updated: 2026-11-05. Applies to Production, UAT and future Development resources.
This is an operating procedure and register template, not proof that monitoring
or rotation is automated. No provider expiry dates or owners have been independently
verified. Record actual metadata before setting renewal dates; never store values,
PATs, connection strings, OTPs, SAS query strings or password hashes in this file.

Use with the [CI/CD guide](14-CI-CD-Deployment-Guide.md).

## 1. Credential and expiry register

Create separate records for each environment, provider account, principal and
consumer. Every row needs an accountable owner and backup owner. Infrastructure,
application and integration roles below are suggested responsibilities, not
confirmed assignments. **Unrecorded does not mean no expiry.**

| Item | Where expiry/validity is checked | Consumers / renewal action | Owner role | Actual expiry |
| --- | --- | --- | --- | --- |
| GHCR classic PAT, Production | GitHub token owner's Settings -> Developer settings -> PATs | Registry credentials on both Production apps; replace before revocation/expiry | Repository/infra | Unrecorded |
| GHCR classic PAT, UAT | Same, for UAT token/account | Both UAT apps; package read permission and org SSO | Repository/infra | Unrecorded |
| Employee SSO `ENTRACLIENTSECRET`, each env | Entra application -> Certificates & secrets | Key Vault value, Container App reference, employee sign-in | Identity/application | Unrecorded |
| SMTP `MAILPASSWORD`, each env | Actual mail provider | Vault and notification sender; test mailbox | Messaging/integration | Unrecorded |
| WhatsApp `OPENWAAPIKEY` / session | Actual gateway/provider/session console | API key plus `OPENWASESSIONID`; test OTP delivery | Integration | Unrecorded |
| `VINCULUMAPIKEY`, each env | Provider account/contract | Stock-sync client; validate against sandbox first | Integration | Unrecorded |
| Internal `APIKEY` / `OUTBOUNDAPIKEY` | Issuer policy and calling-client inventory | Update server and all authorized callers together | Application | Unrecorded |
| PostgreSQL `PGPASSWORD`, each env | DB authentication policy / administrator | Vault and app DB connections; coordinated rollout | Database | Unrecorded |
| Tally `TALLYDBPASSWORD`, each env | Tally DB/account policy | Vault and Tally connector | Finance/integration | Unrecorded |
| Redis access key within `REDISURL` | Actual Azure Redis resource -> Authentication / Access keys | Vault URL password; alternate-key rotation where supported | Infra/application | Unrecorded |
| Storage account key within connection string | Storage account -> Access keys and policy | Vault and all storage clients; use alternate key where supported | Infra | Unrecorded |
| Storage SAS tokens | Token expiry/scope and signing policy | Renew issuing service/consumer; do not save SAS in docs | Infra/application | Unrecorded |
| TLS/custom-domain certificates | Front Door/Container Apps certificate configuration and issuer | Confirm automatic renewal or replace certificate; verify chain/hostname | Infra | Unrecorded |
| Domain registrations | Actual registrar | Renewal, payment details, ownership, DNS continuity | Domain/infra | Unrecorded |
| Blob lifecycle / backup retention | Storage lifecycle and PostgreSQL backup configuration | Retention expiry deletes recovery evidence; keep approved retention | Infra/data owner | Unrecorded |
| Image/package retention | GitHub Packages cleanup policy | Preserve deployed and rollback image versions | Repository | Unrecorded |
| Audit/log retention | Log Analytics and provider retention | Preserve incident/release evidence for agreed period | Infra/security | Unrecorded |
| Flask/JWT signing key `FLASKSECRETKEY` | Application security policy | Coordinated rotation may invalidate sessions/tokens | Application | Policy not recorded |

For every credential record, add: environment, provider, identity/account, secret
name (not value), issuer expiry UTC, Key Vault expiry metadata UTC, consumer apps,
reference mode/version, owner, backup owner, next action, last rotation UTC,
validation evidence link and old-credential revocation date. Keep private account
contact details in the approved restricted register, not this repository.

## 2. What does and does not expire

`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, hostnames, ports and
callback URLs are identifiers/configuration. They can change but are not credentials
that need scheduled password renewal. GitHub stores them as secrets by convention.

GitHub deployment uses OIDC: the workflow obtains short-lived tokens each run.
There is no deployment-client password to renew in the current design. Keep the
federated trust, repository/environment restrictions and Azure role assignments
valid. Renames/transfers or changed subject settings can invalidate the trust.

`GITHUB_TOKEN` is issued automatically for Actions. Do not create a permanent token
with that name or add it to the renewal register as a manually managed PAT.

Managed identities do not require manual client-secret rotation. Their principal,
app attachment, service access and RBAC still require operational ownership.

The employee SSO app's `ENTRACLIENTSECRET` is a different credential and can expire.
OTP, magic-link, login-session and SAS lifetimes are application/security behavior;
their normal short expiry is not an instruction to manually renew every token.

A Key Vault expiration field is metadata separate from the issuer's validity and
rotation process. Saving a new value or changing metadata does not regenerate a
GitHub PAT, Redis key, DB password, SMTP password or Entra credential. No expiry
metadata does not establish that the upstream credential remains valid indefinitely.

## 3. Review and reminders

Proposed operating cadence: weekly inventory review; renewal preparation at 30 days,
escalation at 14 days, validated replacement by 7 days, incident escalation at 1 day
or once expired. Owners must approve policy and actual dates. This document does
not install a scheduled task, send notifications or configure Azure alerts.

Key Vault Event Grid supports `SecretNearExpiry` (30 days before the current
secret's configured expiration), `SecretExpired` and `SecretNewVersionCreated`.
Expiry metadata and an event subscription/notification receiver must be configured.
These events do not independently monitor every upstream provider or a PAT stored
only as a Container App registry credential. Inventory those items separately.

An actionable alert should include environment, resource/secret name, owner,
days remaining and renewal runbook link, without a credential value. Track unresolved
alerts until validation and revocation are recorded.

## 4. Read-only inventory commands

Azure Cloud Shell **PowerShell**; use a signed-in account with the relevant metadata
permissions. These commands list metadata, not secret values:

```powershell
foreach ($vault in @('kv-procure-prod-01', 'kv-procure-uat-01')) {
    Write-Host "Vault: $vault"
    az keyvault secret list --vault-name $vault `
        --query "[].{Name:name,Enabled:attributes.enabled,Expires:attributes.expires}" `
        --output table
}

# Repeat for each employee SSO app's actual client ID, not the GitHub deployment app.
az ad app credential list --id '<SSO-APPLICATION-CLIENT-ID>' `
    --query "[].{Name:displayName,KeyId:keyId,Expires:endDateTime}" --output table

# Show references only; do not add --show-values to a secret listing.
az containerapp show -g rg-procure-uat-01 -n ca-procure-api-uat `
    --query "properties.configuration.secrets[].{Name:name,VaultURL:keyVaultUrl,Identity:identity}" `
    --output table
```

An empty expiry field means metadata is missing, not a confirmed non-expiring
credential. A pinned old Key Vault version can have different attributes from the
latest version returned by a general list; inspect its metadata without retrieving
the value. Provider portals remain the source of truth for upstream expiration.

## 5. Common rotation procedure

1. Inventory every consumer and reference, including both frontend/backend registry
   credentials, external callers, jobs and scripts. Check the environment and owner.
2. Create a replacement at the issuer. Keep the old credential valid during testing
   when the provider supports overlap. Single-password database accounts need a
   coordinated change, alternative account strategy or maintenance window.
3. Add the replacement to the correct environment's approved secret store. Record
   only metadata, owner, expiry and a change/evidence link in the register.
4. Update references/consumers. For version-pinned Key Vault URIs, explicitly point
   the Container App secret to the new version. Changing only the vault value will
   leave pinned consumers on the old version.
5. Restart or deploy the affected app revision as required; coordinate with the
   image deployment workflow. Verify actual application behavior, not merely a
   successful secret-save operation or `/healthz` response.
6. Record validation and recovery instructions. Revoke the old issuer credential
   only after all consumers are confirmed updated. Do not delete an old vault
   version simply because one app was tested.
7. Verify the old credential is no longer accepted where revocation can be tested
   safely. Close the change and update the register/reminders.

Use UAT first for provider/client behavior, with independent UAT credentials. This
does not mean testing Production credentials against UAT services.

## 6. Key Vault reference modes and restart behavior

Pinned: `https://<vault>.vault.azure.net/secrets/<name>/<version>`.
Versionless: `https://<vault>.vault.azure.net/secrets/<name>`.

The supplied UAT inventory used pinned URLs. Pinned URIs keep that version until
explicitly changed. For versionless references, Container Apps can retrieve a newer
version within 30 minutes and restart active revisions that reference it through
environment variables. Plan the restart impact and provider overlap; do not assume
an immediate refresh or silently convert existing pinned references.

App-level secret updates do not create a new app revision by themselves. Direct
secret changes can require a revision restart or new revision. Registry password
rotation is also app-level configuration. Re-selecting an old image does not undo
app-level secrets, database passwords or external-provider revocation.

## 7. Provider-specific renewal checks

- **GHCR PAT:** issue a new classic PAT with `read:packages`; ensure access to all
  required packages, and authorize SSO if applicable. Update credentials on both
  apps in the environment. Verify a new revision/image pull before revoking the old
  token. A currently running cached image does not prove future pulls will work.
- **Employee Entra SSO:** create a replacement client secret on the correct SSO app;
  copy its value securely at creation, not the secret's identifier. Update vault
  and app reference, test a fresh employee login, then revoke the old credential.
  Do not change the GitHub deployment app's identity to fix employee SSO.
- **Redis:** use the service's supported alternate key where available, update the
  password in `REDISURL` with URL encoding exactly once, test application cache/OTP
  behavior, then regenerate the old key. Confirm the actual TLS host and port.
- **Storage:** inventory all clients and SAS dependencies before regenerating an
  account key; issued SAS tokens signed by that key can stop working. Test uploads,
  downloads and required signed links after the change.
- **PostgreSQL/Tally:** coordinate account/password updates with connection pools
  and jobs; test actual database operations. Changing a vault secret alone does
  not change the database account password.
- **SMTP/OpenWA/Vinculum/internal API:** follow the issuer's expiry/revocation
  process and test the corresponding business integration against approved targets.
- **Certificates/domains:** verify issuer/registrar dates and automatic-renewal
  status, domain validation, DNS, payment/account access and the served TLS chain.
  Do not assume a managed certificate also renews the underlying domain registration.

## 8. Incident and recovery notes

An expired PAT often appears as an image-pull authorization failure. An expired
employee SSO secret can fail sign-in while `/healthz` remains healthy. A database or
Redis authentication failure can leave the process running but business flows down.
Identify the failing identity/provider first; do not regenerate unrelated keys.

For suspected exposure, follow incident handling and prioritize revocation and
replacement rather than the normal overlap period. Credential rollback is only
possible if the prior credential remains valid and approved for reuse. Image
rollback alone cannot repair an expired or revoked credential.

If a script fails partway, stop. Validate complete mapping/permissions before
re-running the whole file. Do not continue past a role-assignment error by pasting
remaining commands independently.

## Sources

- [Key Vault monitoring events](https://learn.microsoft.com/en-us/azure/key-vault/general/event-grid-overview)
- [Container App Key Vault references](https://learn.microsoft.com/en-us/azure/container-apps/manage-secrets)
- [GitHub Container Registry authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
- [Key Vault roles and role-assignment permissions](https://learn.microsoft.com/en-us/azure/key-vault/general/rbac-guide)
