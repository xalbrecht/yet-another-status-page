# Roles and Service Groups

Every user has zero or more **roles**. The roles decide which parts of the admin area a user sees and which data the user can read or change. Only an admin assigns roles (**Administration → Users**, field **Roles**).

A user **without a role** can sign in but cannot enter the admin area. The rights of several roles add up.

## Roles

| Role | Purpose |
|------|---------|
| **Admin** | Full access, no restriction by service group. |
| **Service desk** | Reports and maintains incidents and maintenances, sends notifications. |
| **Product manager** | Plans maintenances and reads the availability report for the own services. |

## Service group scope

Service desk and product manager each have their own scope of **service groups**. A user with one of these roles sees and changes only incidents, maintenances and notifications that belong to services in the scope.

For each of the two roles the user form has two fields:

- **All service groups** (checkbox): the scope covers every group, including future ones.
- **Service groups** (selection): the scope covers only the chosen groups. The field appears when the checkbox is cleared.

Without the checkbox and without a chosen group the scope is empty and the role has **no access**.

An incident or maintenance can affect several services. Reading needs at least one affected service in the scope. Changing, deleting and creating needs **all** affected services in the scope. Entries without any service are changed only by admins and by users whose scope is "all service groups".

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
| Services and service groups: read | `services.read` | yes | yes | yes |
| Services and service groups: change | `services.write` | yes | no | no |
| Subscribers | `subscribers.manage` | yes | no | no |
| Users | `users.manage` | yes | own record only | own record only |
| Media | `media.manage` | yes | yes | no |
| Settings, email settings, SMS settings | `settings.manage` | yes | no | no |
| Availability report settings, status message | `report-settings.manage` | yes | no | no |
| System information | `system.info` | yes | no | no |
| Status log rebuild | `statuslog.rebuild` | yes | no | no |
| Assign service groups to users (not yet in effect) | `groups.assign` | yes | no | no |

Each row is one **right** with a fixed name. The access checks in the code use these names, and the table shows the default assignment to the roles. The assignment is fixed in code for now.

"Scope" means: only for services in the service groups of the user. Reports of a user with a scope contain only these services, and the figures are calculated from them, not taken from the overall report.

Public read access is unchanged. The status page, the public API and the feeds do not depend on roles.

## Rules for users and roles

- **The first user** of an empty installation becomes admin. Otherwise nobody could assign roles.
- **New users have no role**, including users that [single sign-on](../getting-started/configuration.md#ssooidc-authentication-optional) creates at the first login. They sign in but see nothing until an admin sets roles.
- **The last admin** cannot be deleted and cannot lose the admin role.
- **Only admins** change roles and scopes. A user cannot give roles to themselves.

## API access

Requests with a session cookie or an [API key](../api/payload-rest.md#api-keys) run as the user and follow the same rules. Create a dedicated user with the role and scope that the script needs.
