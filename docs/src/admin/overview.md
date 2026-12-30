# Admin Overview

The Yet Another Status Page admin panel is powered by Payload CMS and provides a comprehensive interface for managing your status page.

## Dashboard

The dashboard shows at-a-glance metrics:

- **Active Incidents** (Aktive Störungen) - Current unresolved incidents
- **Upcoming Maintenances** (Geplante Wartungen) - Scheduled or in-progress maintenance windows
- **Notification drafts** (Benachrichtigungsentwürfe) - Notifications waiting to be sent
- **Scheduled notifications** (Gepl. Benachrichtigungen) - Notifications being processed
- **Email Subscribers** (E-Mail-Abonnenten) - Active email subscribers
- **SMS Subscribers** (SMS-Abonnenten) - Active SMS subscribers

Above the metrics a notice appears when subscriptions wait for approval or confirmation: "N subscription(s) waiting for approval or confirmation" (Abonnenten ansehen). A click opens the list of these subscribers, see [Approval and confirmation](./subscribers.md#approval-and-confirmation). Only accounts with the right `subscribers.manage` see the notice.

Below the metrics, the card **System** shows which build is running: image tag, build date and commit (only if the image was built with build information, see [Build information](../getting-started/installation.md#build-information-optional)), the version from `package.json`, the Node.js version, the start time of the process, whether the process runs in a container and the last applied migration. A line with the tag and the build date, or the version for a build without image information, also appears at the bottom of the sidebar. If a value cannot be read, the card shows "unknown" instead of an error. Only signed-in users can see this information.

## Navigation

The admin panel is organized into sections. A section or an entry appears only for accounts with the matching right (see [Roles and Service Groups](./roles.md)).

### Status

- **Service Groups** - Logical groupings of services
- **Services** - Individual services to monitor
- **Incidents** - Service disruptions and issues
- **Maintenances** - Scheduled maintenance windows
- **Templates** - Ready-made titles and texts for incidents and maintenances, see [Templates](./templates.md)
- **Status message** - Maintenance mode and a custom text for the status banner (admins only), see [Configuration](../getting-started/configuration.md#status-message)

### Availability

- **Availability report** - Availability of the services in a period, with export and email dispatch, see [Availability Report](./availability-report.md)
- **Availability report settings** - Target value and rules for classifying old incidents (admins only)

### Helper functions

The group is closed by default.

- **Status log** - Automatic record of every service status change (read-only). See [Situation Overview](./situation-overview.md#status-log)
- **Recalculate old incidents** - Rebuilds the status log from old incidents (admins only), see [Recalculating Old Incidents](./status-log-maintenance.md)

### Notifications

- **Notifications** - Manage and send notifications
- **Subscribers** - Manage subscriber list

### Admin

- **Users** - Admin user accounts (enable API keys here for programmatic access; see [Payload REST & GraphQL](../api/payload-rest.md#api-keys))
- **Media** - Uploaded files and images
- **Roles and rights** - Roles and their rights as a matrix (admins only), see [Roles and Service Groups](./roles.md)
- **Areas** - Named sets of service groups (admins only), see [Roles and Service Groups](./roles.md#areas-and-service-group-scope)

### Configuration

- **Site Settings** - Tabs General (name, SEO), Start page (situation overview, boxes), Refresh, Appearance (logo, legend, accent color, custom CSS, status labels), Localization and Help (contacts)
- **Email Settings** - SMTP configuration and email subscriptions
- **SMS Settings** - Twilio configuration, SMS subscriptions, and message templates
- **Ticker** - Moving text band and environment label, see [Ticker and Environment Label](./ticker.md)

### Help

- **Manual and FAQ** - The help for the admin panel, see [Help](./help.md)

## Language of the admin panel

The admin panel uses the interface language of the server (`DEFAULT_LANGUAGE`, default English, see [Configuration](../getting-started/configuration.md#interface-language)). The menu names are:

| English | German |
|---------|--------|
| Status | Status |
| Service Groups | Dienstgruppen |
| Services | Dienste |
| Short codes | Kürzel |
| Incidents | Störungen |
| Maintenances | Wartungen |
| Templates | Vorlagen |
| Status message | Statusmeldung |
| Availability | Verfügbarkeit |
| Availability report | Verfügbarkeitsbericht |
| Availability report settings | Einstellungen Verfügbarkeitsbericht |
| Helper functions | Hilfsfunktionen |
| Status log | Statusprotokoll |
| Recalculate old incidents | Alte Störungen nachrechnen |
| Notifications (section and collection) | Benachrichtigungen |
| Subscribers | Abonnenten |
| Admin | Administration |
| Users | Benutzer |
| Media | Medien |
| Roles and rights | Rollen und Rechte |
| Areas | Bereiche |
| Configuration | Konfiguration |
| Site Settings | Website-Einstellungen |
| Email Settings | E-Mail-Einstellungen |
| SMS Settings | SMS-Einstellungen |
| Ticker | Laufband |
| Help | Hilfe |
| Manual and FAQ | Handbuch und FAQ |

Field names, descriptions, buttons and messages of the admin panel are translated as well. Texts that editors enter themselves (titles, update messages) stay as entered.

## Roles

What a user sees and changes depends on the user's roles (admin, service desk, product manager) and on the service groups assigned to them. See [Roles and Service Groups](roles.md).

## Workflow Overview

```
┌─────────────────────────────────────────────────────────────┐
│  1. Create Services                                         │
│     Define your infrastructure components                    │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│  2. Incident Occurs                                         │
│     Create incident → Notification draft auto-created       │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│  3. Review & Send                                           │
│     Go to Notifications → Review → Send                     │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│  4. Add Updates                                             │
│     Post updates → New notification drafts auto-created     │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│  5. Resolve                                                 │
│     Mark resolved → Final notification                      │
└─────────────────────────────────────────────────────────────┘
```

## Saving and cancelling

Every form in the admin area has a **Cancel** button to the left of **Save**. It leaves the form without saving:

- On the form of a collection (incident, maintenance, service, user and so on) **Cancel** leads back to the list of that collection.
- On a settings page (a global) **Cancel** leads back to the dashboard.
- Without changes the admin area goes back at once. With unsaved changes it asks first. **Stay on this page** keeps the form, **Leave anyway** drops the changes.

In the dialog **Roles and rights** **Cancel** does not leave the page. It returns the matrix to the saved state (see [Roles and Service Groups](roles.md)).

## Quick Actions

### Creating an Incident

1. Go to **Status → Incidents**
2. Click **Create New**
3. Fill in the title, affected services, status, and impact
4. Click **Save**
5. A notification draft is automatically created

### Scheduling Maintenance

1. Go to **Status → Maintenances**
2. Click **Create New**
3. Set the title, affected services, and schedule
4. Click **Save**
5. A notification draft is automatically created

### Sending Notifications

1. Go to **Notifications → Notifications**
2. Find the draft notification
3. Review and edit the content if needed
4. Click **Send Notification Now**
