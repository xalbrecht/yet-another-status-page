# Roles and Service Groups

Every user has zero or more **roles**. The roles decide which parts of the admin area a user sees and which data the user can read or change. Only an admin assigns roles (**Administration → Users**, field **Roles**).

A user **without a role** can sign in but cannot enter the admin area. The rights of several roles add up.

## Roles

| Role | Purpose |
|------|---------|
| **Admin** | Full access, no restriction by service group. |
| **Service desk** | Reports and maintains incidents and maintenances, sends notifications. |
| **Product manager** | Plans maintenances and reads the availability report for the own services. |

The names above are the English names. With a German interface (`DEFAULT_LANGUAGE=de`) the roles are called **Admin**, **ServiceDesk** and **Produktmanager**. The identifiers `admin`, `servicedesk` and `produktmanager` are the same in every language. An update renames the two roles only if they still carry the old English name: a name that an administrator changed stays.

The three roles ship with every installation and cannot be deleted. The admin role always has all rights and cannot be changed. Further roles are records in the collection `roles` (REST: `/api/roles`, admin only). A role has an identifier (lowercase letters, digits and hyphens, up to 40 characters, unchanged once created), a name and a list of rights from the table below. A role that is still assigned to users cannot be deleted.

### The dialog "Roles and rights"

Admins edit roles in **Administration → Roles and rights** (`/admin/collections/roles`). Other users do not see the menu entry, and the page is not found for them.

The dialog shows a matrix: one row per right, grouped by topic, and one column per role.

- **Rights:** tick a right to give it to a role. Rights marked *with group scope* only apply to the service groups of the user (see below). Rights and names change when you press **Save**. **Cancel** returns to the saved state and stays on the page.
- **Admin column:** the admin role has all rights, also future ones. Its column and its name cannot be changed.
- **Locked rows:** *Assign roles* and *Define roles* are not rights that can be given. They stay with the admin role, because both would lead to the admin role.
- **New role:** enter a name and press **Create role**. The identifier is derived from the name and cannot be changed later. A new role has no rights at first.
- **Delete:** only roles that are not built in and that no user carries. The dialog asks for confirmation.
- **Careful with two rights:** `users.manage` changes email and password of other accounts (but never roles and never admin accounts). `settings.manage` gives access to stored credentials (SMTP, SMS).

## Areas and service group scope

An **area** is a named set of service groups. Admins maintain areas in **Administration → Areas** (`/admin/collections/areas`, REST: `/api/areas`, admin only). An area has an identifier (lowercase letters, digits and hyphens, up to 40 characters, unchanged once created), a name and at least one service group. A service group may belong to several areas.

The area **Gesamt** (identifier `all`) is built in. It always covers every service group, including groups created later. It cannot be changed or deleted. A new service group lies in **Gesamt** only until an admin adds it to another area.

Every role except admin has its own scope of service groups per user. A user with such a role sees and changes only incidents, maintenances and notifications that belong to services in the scope.

The user form has the field **Service group assignments**. One entry per role contains:

- **Role**: the role the entry belongs to.
- **Areas**: the areas that apply in this role. The scope is the union of the service groups of these areas.

Without an entry and without an area the scope is empty and the role has **no access**. If a user holds several roles that carry a right, the scope for that right is the union of the scopes of these roles.

A change to an area applies to everyone who carries it: extending it gives access to the added groups, shrinking it takes access away. The application keeps the areas in memory for up to 10 seconds. A request that runs while the change is being saved, and every other instance of the application, may still see the old state for up to 10 seconds. An area can only be deleted while nobody carries it.

**API:** The entries of `assignments` carry `areas` (identifiers) instead of the former fields `allGroups` and `groups`. An update installs the migration `20261204_200000_areas`: the former checkbox "All service groups" becomes **Gesamt**, each distinct list of service groups becomes an area named after its groups (equal lists share one area), which an admin can rename.

An incident or maintenance can affect several services. Reading needs at least one affected service in the scope. Changing, deleting and creating needs **all** affected services in the scope. Entries without any service are changed only by admins and by users whose scope is **Gesamt**.

Admins have no scope: the rules above never restrict them.

## What each role can do

| Area | Right | Admin | Service desk | Product manager |
|------|-------|-------|--------------|-----------------|
| Incidents: read | `incidents.read` | yes | yes, scope | yes, scope |
| Incidents: create, change, delete | `incidents.write` | yes | yes, scope | no |
| Maintenances: read | `maintenances.read` | yes | yes, scope | yes, scope |
| Maintenances: create, change, delete | `maintenances.write` | yes | yes, scope | yes, scope |
| Message templates | `templates.manage` | yes | yes | no |
| Notifications (drafts, sending) | `notifications.manage` | yes | yes, scope | no |
| Availability report: view, export | `report.view` | yes | no | yes, scope |
| Availability report: send by email | `report.send` | yes | no | yes, scope |
| Status log (read) | `statuslog.read` | yes | no | yes, scope |
| Services and service groups: read all (without the right, visitors read only active services and groups with an active service) | `services.read` | yes | yes | yes |
| Services and service groups: change | `services.write` | yes | no | no |
| Short code of services (see [Short Code](./services.md#short-code)) | `services.shortcode.write` | yes | no | yes, scope |
| Subscribers | `subscribers.manage` | yes | no | no |
| Subscriber groups: create, change, delete (members need `subscribers.manage`) | `subscriber-groups.manage` | yes | yes | no |
| Users | `users.manage` | yes | own record only | own record only |
| Media | `media.manage` | yes | yes | no |
| Settings, email settings, SMS settings | `settings.manage` | yes | no | no |
| Availability report settings, status message | `report-settings.manage` | yes | no | no |
| Ticker and environment label | `ticker.manage` | yes | no | no |
| System information | `system.info` | yes | no | no |
| Status log rebuild | `statuslog.rebuild` | yes | no | no |
| Assign service groups to users (scope: own areas; needs `users.manage`) | `groups.assign` | yes | no | no |

Each row is one **right** with a fixed name. The access checks in the code use these names, and the table shows the default assignment to the roles. The assignment of rights to the three default roles is stored in the collection `roles`; a migration creates it from this table.

Without `settings.manage` the three settings pages (Site Settings, Email Settings, SMS Settings) are not in the menu and the pages are "Nothing found". The API still returns the public fields, because the status page reads them.

Without `media.manage` the Media page is not in the menu either. Uploaded files stay publicly readable through the API.

"Scope" means: only for services in the service groups of the user. Reports of a user with a scope contain only these services, and the figures are calculated from them, not taken from the overall report.

Public read access is unchanged. The status page, the public API and the feeds do not depend on roles.

## Rules for users and roles

- **The first user** of an empty installation becomes admin. Otherwise nobody could assign roles.
- **New users have no role**, including users that [single sign-on](../getting-started/configuration.md#ssooidc-authentication-optional) creates at the first login. They sign in but see nothing until an admin sets roles.
- **The last admin** cannot be deleted and cannot lose the admin role.
- **Only admins** define roles and assign roles. Scopes are changed by admins and by users with an *area admin* role (see below). A user cannot give roles to themselves.
- **Admin accounts** are changed (email, password, API key, deletion) only by an admin or by the account itself. The right `users.manage` does not reach them. It also never changes roles.
- **A refused change** to an account answers with HTTP 409 and the reason, for example when the account has more rights than your own, when it is the last admin, or when the password of the demo account is locked.

## Area admin

A role that carries `groups.assign` lets its users assign areas to other users. Admins create such a role in the dialog **Roles and rights**, for example named *Area admin*. The right needs `users.manage`; the dialog sets it together with `groups.assign`, and the server rejects a role with `groups.assign` but without `users.manage`.

The scope of the right `groups.assign` is the scope of the area admin. Rules the server enforces on every change of the field **Service group assignments**:

- The area admin assigns and removes only areas whose service groups all lie inside the own scope. **Gesamt** only with **Gesamt**. An area without service groups counts as outside. The picker lists every area; the server rejects a foreign area with the reason.
- Only entries for roles the account already has. The role list stays with admins.
- The own account is fixed, so an area admin cannot widen the own scope.
- Admin accounts and accounts with more rights or a larger scope than the own are not changed. This rule also applies to the state after the change: an area admin cannot give an account an area that would put it out of reach.
- A new account gets no assignment from an area admin, because it has no role yet. An admin sets the roles first.

The rights of the managed account must be a subset of the area admin's own rights. An area admin who carries only `users.manage` and `groups.assign` therefore cannot change a ServiceDesk account. Give the user the ServiceDesk role as well (roles add up), for example with the scope of area **A** for both roles. The user then manages ServiceDesk accounts of area **A**.

## API access

The field `roles` of a user holds role identifiers. With `depth=0` (and in stored data) these are plain strings such as `"admin"`; with a higher depth the API returns the role records. Reading `/api/users/me` without `depth=0` returns role records.

Requests with a session cookie or an [API key](../api/payload-rest.md#api-keys) run as the user and follow the same rules. Create a dedicated user with the role and scope that the script needs.
