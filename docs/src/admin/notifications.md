# Notification Workflow

Yet Another Status Page includes a powerful notification system that automatically creates notification drafts and allows you to review before sending.

## How It Works

```
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Create/Update   │ ──▶ │  Draft Created   │ ──▶ │  Review & Send   │
│  Incident or     │     │  Automatically   │     │  from Admin      │
│  Maintenance     │     │                  │     │                  │
└──────────────────┘     └──────────────────┘     └──────────────────┘
```

### Automatic Draft Creation

Notification drafts are **automatically created** when:

1. **New Incident Created** - A draft with incident details is created
2. **Incident Updated** - When you add an update to the timeline, a new draft is created
3. **New Maintenance Scheduled** - A draft with schedule details is created
4. **Maintenance Updated** - When you add an update, a new draft is created

### Manual Review & Send

Notifications are **never sent automatically**. You must:

1. Go to **Notifications → Notifications** (Benachrichtigungen → Benachrichtigungen)
2. Review the draft content
3. Edit if needed
4. Click **Send Notification Now**

This gives you full control over what gets sent to subscribers.

## Notification Statuses

| Status | Description |
|--------|-------------|
| **Draft** | Created but not sent. Can be edited. |
| **Scheduled** | Being processed for sending. |
| **Sent** | Successfully delivered to subscribers. |
| **Failed** | Sending failed. Can retry. |

## Notification Channels

Each notification can be sent via:

- **Email** - Sends to email subscribers only
- **SMS** - Sends to SMS subscribers only
- **Both** - Sends to all subscribers

## Email Notifications

### Content

Email notifications include:

- Subject line
- Formatted HTML body
- Call-to-action button linking to the status page
- Unsubscribe link and link to the service group choice, unless switched off (see [Distribution lists](subscribers.md#distribution-lists))

### Headers

Emails to subscribers who can unsubscribe include:

- `List-Unsubscribe` header for one-click unsubscribe (points to `/api/unsubscribe/{token}`, which accepts the `POST` of the mail client)
- `List-Unsubscribe-Post` header for RFC 8058 compliance

### Configuration

Configure SMTP in **Configuration → Email Settings** (Konfiguration → E-Mail-Einstellungen):

- Enable Email Subscriptions toggle
- SMTP Host, Port, Security
- Authentication credentials
- From address and name

## SMS Notifications

### Content

SMS messages are generated from customizable templates and include:

- Site name prefix
- Emoji indicator (🚨 incident, 🔧 maintenance)
- Title and status
- Scheduled times (for maintenance)
- Link to status page

### Configuration

Configure Twilio in **Configuration → SMS Settings** (Konfiguration → SMS-Einstellungen):

- Enable SMS Subscriptions toggle
- Account SID
- Auth Token
- From phone number OR Messaging Service SID

### SMS Templates

The default texts of notification emails and the default SMS templates are in the interface language of the installation (`DEFAULT_LANGUAGE`, English by default, see [Configuration](../getting-started/configuration.md#interface-language)). Existing templates saved in **Configuration → SMS Settings** keep their text.

You can customize SMS message templates in **Configuration → SMS Settings** (Konfiguration → SMS-Einstellungen) under the "SMS Templates" section. Available placeholders:

- `{{siteName}}` - Your site name
- `{{title}}` - Incident/maintenance title
- `{{status}}` - Current status
- `{{message}}` - Update message
- `{{schedule}}` - Maintenance schedule
- `{{url}}` - Link to the page

Configure **Title Max Length** and **Message Max Length** to control how content is truncated to fit SMS limits.

## Push Messages (ntfy)

A notification has an optional field **ntfy message** (ntfy-Nachricht): a short text of up to 500 characters for a push message via [ntfy](https://ntfy.sh). The application does not send push messages itself. A connection that reads sent notifications through the [Payload REST API](../api/payload-rest.md) can use the field `ntfyBody`: if it is set, the connection uses it as the text of the push message, otherwise it derives a text from `title` or `smsBody`. Such a connection should sign in with an API key of its own user (see [API keys](../api/payload-rest.md#api-keys)).

The field holds only the text. Title, urgency and tags of the push message are not part of it. The connection derives them from the incident or maintenance the notification belongs to (`relatedIncident` or `relatedMaintenance`, with its impact and status).

[Templates](./templates.md) carry an ntfy text as well.

## Choosing who is notified

Every notification has a **Notify** setting. Drafts take it from their [incident](incidents.md#who-is-notified) or [maintenance](maintenances.md#who-is-notified):

- **All subscribers** (default): every subscriber who may receive notifications and whose [service group choice](subscribers.md#service-group-choice) fits.
- **Selected groups and subscribers**: the members of the chosen [subscriber groups](subscribers.md#subscriber-groups) and the subscribers picked one by one. This choice takes precedence over the service group choice. Approval, confirmation and **Active** still apply. A subscriber chosen twice gets one message.

A selection needs at least one group or subscriber. If the last chosen group is deleted, the draft shows 0 recipients and cannot be sent. It is never sent to everyone instead.

Picking individual subscribers needs the right **Subscribers** (`subscribers.manage`). Without it you see a note that individual subscribers are selected, and saving keeps them.

Save a changed selection before sending. Visitors cannot see who is notified.

## Recipient Count

The notification form shows the estimated recipient count based on:

- Selected channel (Email/SMS/Both)
- Active subscribers matching that channel (email subscribers also need approval and a confirmed address, see [Managing Subscribers](./subscribers.md#approval-and-confirmation))
- The service group choice of the subscribers: only those with **All service groups** or with a group of the services the related incident or maintenance affects (see [Service group choice](./subscribers.md#service-group-choice))

After sending, it shows the actual number of recipients.

## Retrying Failed Notifications

If a notification fails:

1. The error message is displayed in the notification form
2. The **Retry Send** button allows you to attempt again
3. Fix any configuration issues before retrying

Common failure reasons:

- SMTP not configured
- Twilio not configured
- Invalid credentials
- Network issues

## Best Practices

### Writing Notifications

1. **Be concise** - Get to the point quickly
2. **Include impact** - What services are affected?
3. **Set expectations** - When will it be resolved?
4. **Provide updates** - Keep subscribers informed

### Timing

1. **Send promptly** - Notify as soon as you're aware
2. **Update regularly** - Post updates at least hourly during incidents
3. **Confirm resolution** - Always send a final "resolved" notification

### Testing

1. Create a test subscriber (your email/phone)
2. Create a test incident
3. Send the notification to verify delivery
4. Delete test data when done

## Subscribers

Go to **Notifications → Subscribers** (Benachrichtigungen → Abonnenten). Types, approval, confirmation, the service group choice, deactivating and unsubscribing are described in [Managing Subscribers](./subscribers.md).

## Automation & Jobs Queue

Notifications are sent via a background jobs queue:

- Prevents timeouts for large subscriber lists
- Automatic retries on failure (up to 3 attempts)
- Progress tracking in the notification status

The queue processes immediately in development and can be scaled with workers in production.
