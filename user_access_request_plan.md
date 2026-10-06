# UAT Plan: Procure User Access Requests

## Goal

Add one feature to Procure: **a Super Admin can review access requests and manage whether users can access the application.**

Microsoft Entra confirms an employee’s identity. Procure decides whether that person has an account, which Procure role they receive, and whether their account is active.

Keep existing login options. Do not redesign authentication or the Azure architecture as part of this feature.

## Version 1 scope

Build these parts:

1. Add account status to the existing `users` table.
2. Record access requests from Entra users who do not have a Procure account.
3. Add a separate `is_super_admin` permission flag to existing user accounts and restrict review actions to it. Do not add or change a Procure role ID.
4. Add **User Directory** and **Access Requests** to **Update Data → Users**.
5. Notify Super Admins about new requests and users about approvals.
6. Ensure blocked and pending accounts cannot access Procure.

## Database changes

### `users` table

Add `status` with these allowed values:

- `active`
- `pending`
- `blocked`

Set all existing users to `active` during the migration, so current access is preserved. New users must not become active unless approved.

Keep existing roles and role IDs unchanged. Super Admin is a separate boolean permission on `users`, not a Procure role; the existing Dev role does not automatically grant Super Admin permission.

### `access_requests` table

Store only what the first version needs:

- Request ID
- Verified email
- Display name, if Microsoft provides it
- Status: `pending`, `approved`, or `blocked`
- Request date
- Reviewer and review date
- Assigned role ID, for approved requests

Prevent repeated Entra sign-ins from creating duplicate pending requests for the same email.

## Sign-in behavior

### Entra sign-in

After Microsoft verifies the person:

- **Procure user exists and is active:** continue the current sign-in flow and issue the Procure JWT.
- **User is pending:** do not issue a JWT. Show: “Your access request is waiting for review.”
- **User is blocked:** do not issue a JWT. Show: “You do not currently have access to Procure. Contact your administrator.”
- **No Procure user exists:** create one pending access request, notify Super Admins, and show: “Your access request has been sent for review. Please try again later.”

Do not create an active user or assign a role during sign-in.

### Other login methods

Keep password, magic-link, and vendor OTP behavior unchanged, except that the backend must deny login to existing Procure users whose status is `pending` or `blocked`.

For an unknown email entered into password login, show “Contact your administrator.” Do not create a request from an unverified email in this version.

## Super Admin permissions

Super Admins can:

- View and search access requests.
- Approve a request and select a Procure role.
- Block a request.
- Search Procure users.
- Block an active user.
- Reactivate a blocked user.
- Change an existing user’s role if that permission is approved for this release.

Only Super Admins can approve or block requests and change account status. Enforce this on the backend API, not only by hiding UI controls.

Set up the first Super Admin through a controlled database/admin process. After bootstrap, an active Super Admin can grant the flag to another active user or revoke it from another user in User Directory. The backend must verify the acting user’s current flag; never permit self-promotion, self-revocation, or changes through the generic user-edit endpoint. Do not allow blocking, deleting, or revoking the permission from the last active Super Admin.

## Users page structure

Under **Update Data → Users**, show two sections:

### User Directory

Show existing Procure accounts with:

- Name
- Email
- Role
- Status
- Super Admin permission
- Actions

Add search by name or email and a status filter: **All / Active / Pending / Blocked**.

Actions:

- Active: block; change role if allowed.
- Pending: approve with a selected role, or block.
- Blocked: reactivate.
- Active non-admin: grant Super Admin permission; existing Super Admin: revoke permission, with confirmation.

Ask for confirmation before blocking, reactivating, changing a role, or changing Super Admin permission.

### Access Requests

Show:

- Verified email
- Name, if available
- Request date
- Status
- Review action

Show pending requests first. The Super Admin opens a request, selects a role, and approves or blocks it.

After approval, create the Procure user as `active`, save the selected role, and close the request as approved. The person then appears in User Directory.

## Email notifications

Use the project’s existing email service if it works for this purpose.

- On a new request, email the Super Admin review recipient.
- On approval, email the user that Procure access is ready.
- On block, send no email to the requester.
- Do not put passwords, JWTs, or Microsoft tokens in email.
- If email delivery fails, keep the request decision saved. Show or log the delivery failure so it can be handled.

Do not build a new email queue for this UAT feature.

## Backend and session checks

Review the existing Entra login, password login, magic-link login, vendor OTP login, and JWT validation paths.

- Check account status before issuing a Procure JWT.
- Check status when validating protected requests, so blocking a logged-in user stops their access.
- Keep existing role-based authorization checks in place.
- Return clear pending/blocked responses to the frontend.
- Do not expose sensitive identity details in error messages.

## UAT sequence

1. Apply the database migration in Development.
2. Confirm all existing users remain active with their original roles.
3. Test the Entra flow for an active user.
4. Test Entra sign-in for an unknown user; confirm one pending request is created and no JWT is issued.
5. Test the pending request screen and Super Admin notification.
6. Approve the request with a role; confirm the user becomes active and receives the approval email.
7. Sign in as the newly approved user; confirm the Procure JWT and assigned role work.
8. Block an existing active test user; confirm new sign-in and their existing JWT are both denied.
9. Reactivate the test user; confirm sign-in works again.
10. Grant Super Admin permission to an active test user; verify it can access review actions. Revoke it and verify those actions are denied.
11. Confirm a non-Super Admin cannot approve, block, reactivate accounts, or grant/revoke Super Admin permission, including by calling the backend API directly.
12. Confirm the last active Super Admin cannot be blocked, deleted, or demoted.
13. Confirm password, magic-link, and vendor OTP flows still work for eligible active users.
14. Repeat these checks in Staging with test accounts before UAT sign-off.

## Keep out of this release

Do not add a new audit platform, background email queue, vendor access-request workflow, new identity provider, or new multi-company account model. Keep this release focused on the access-request and account-status feature needed for UAT.