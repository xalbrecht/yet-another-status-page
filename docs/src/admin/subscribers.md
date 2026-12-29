# Managing Subscribers

Subscribers receive notifications about incidents and maintenance windows.

## Subscription Types

| Type | Description |
|------|-------------|
| **Email** | Receives notifications via email |
| **SMS** | Receives notifications via text message |

Each subscriber has one type. Users who want both should create two subscriptions.

## Adding Subscribers

### Manual Addition

1. Go to **Notifications → Subscribers** (Benachrichtigungen → Abonnenten)
2. Click **Create New**
3. Fill in:
   - **Type** - Email or SMS
   - **Email Address** (E-Mail-Adresse) - Email address (for email type)
   - **Phone Number** (Rufnummer) - Phone number with country code (for SMS type)
   - **All service groups** (Alle Dienstgruppen) - On by default. Switch it off to choose groups, see [Service group choice](#service-group-choice)
   - **Service groups** (Dienstgruppen) - Appears only without **All service groups**. At least one group is required
   - **Approved** (Freigegeben) - Operator approval, see [Approval and confirmation](#approval-and-confirmation)
   - **Address confirmed** (Adresse bestätigt) - Whether the subscriber clicked the confirmation link
   - **Active** - Whether to send notifications
4. Click **Save**

### Public Subscription

Users can subscribe via the public status page:

1. Click the "Subscribe" button on the status page
2. Enter their email address
3. Keep **All service groups**, or choose the service groups they want to hear about (see [Service group choice](#service-group-choice))
4. They receive a confirmation email and appear in the Subscribers list

SMS subscriptions through the status page are disabled, because there is no way to confirm a phone number. `POST /api/subscribe` with `type: "sms"` answers with HTTP 503.

## Subscriber Fields

| Field | Description |
|-------|-------------|
| Type | Email or SMS |
| Email Address | Email address (for email subscribers) |
| Phone Number | Phone number with country code (for SMS) |
| All service groups (`allGroups`) | On: the subscriber receives notifications about every service group. Default. Shown as a column in the list |
| Service groups (`serviceGroups`) | The chosen groups, used only when `allGroups` is off |
| Subscriber groups (`groups`) | The [subscriber groups](#subscriber-groups) this subscriber belongs to |
| Approved (`verified`) | Operator approval |
| Address confirmed (`addressConfirmed`) | Subscriber clicked the link in the confirmation email |
| Active | Whether to receive notifications |
| Can unsubscribe (`allowUnsubscribe`) | Email only, on by default. See [Distribution lists](#distribution-lists) |
| Test record (`isTest`) | Marker for records that were created only for testing, see [Test records](#test-records) |
| Verification Token | Auto-generated token for verification |
| Unsubscribe Token | Auto-generated token for unsubscribe links |

## Active vs Inactive

- **Active** - Subscriber will receive notifications
- **Inactive** - Subscriber will NOT receive notifications

Subscribers become inactive when:

- They click the unsubscribe link in an email
- An admin manually deactivates them

## Unsubscribe Flow

Each email includes an unsubscribe link, unless it is switched off (see [Distribution lists](#distribution-lists)):

```
https://status.example.com/unsubscribe/{token}
```

When clicked:

1. User sees a confirmation message
2. Subscription is set to inactive
3. They no longer receive notifications

The unsubscribe link is unique per subscriber and doesn't expire.

Mail clients that offer their own "Unsubscribe" button use the `List-Unsubscribe` header instead. They send a `POST` to `/api/unsubscribe/{token}` and the subscription is set to inactive without a confirmation page. A browser opening that address is redirected to the page above.

## Distribution lists

A subscriber can be a distribution list. Every reader of the list gets the same personal links and could unsubscribe all the others or change their service group choice. Switch off **Can unsubscribe** (Darf sich abmelden) on such a subscriber. Then:

- Emails to it carry no unsubscribe link, no link to the group choice and no `List-Unsubscribe` header.
- Links from earlier emails are refused. The pages `/unsubscribe/<token>` and `/subscription/<token>` say that an administrator manages the subscription, and the API answers with HTTP 403.
- Only an administrator changes its service groups or deactivates it.

Switching the box on again makes earlier links work again. **Include unsubscribe links** (Abmeldelinks mitsenden) under **Configuration → Email Settings** does the same for all subscribers at once. This also takes the group choice away from everyone who uses it for themselves. Only turn it off when you manage all recipients yourself: mail providers and anti-spam rules expect an opt-out in notification mails.

Both switches are on by default, so existing subscribers keep their links until you change one.

## Service group choice

A subscriber can limit notifications to the service groups that matter to them. Without a choice the subscriber receives everything.

**Where the choice is made**

- In the dialog **Subscribe** on the status page. **All service groups** is preselected. Without it at least one group must be chosen.
- In the form of the subscriber in the admin area (fields **All service groups** and **Service groups**). The field **Service groups** needs at least one group once **All service groups** is off.
- Later by the subscriber: every notification email carries the link "Change service group selection", unless it is switched off (see [Distribution lists](#distribution-lists)). It opens the page `/subscription/<token>` (the token is the one of the unsubscribe link). The page saves the new choice and leaves the address and everything else as it is. For a cancelled subscription the page only shows a note, the choice cannot be changed. A new subscription after a cancellation replaces the old choice.

**Which notifications reach a subscriber**

A notification belongs to the service groups of the services that the related incident or maintenance affects (both, if both are set). The subscriber receives it if **All service groups** is on or if at least one of the chosen groups is among them. Approval, confirmation and **Active** apply in addition, see [Approval and confirmation](#approval-and-confirmation).

If the groups cannot be determined, every subscriber who may receive notifications gets the notification. This happens for a notification without a related incident or maintenance, with a related entry that no longer exists, or with a service that has no group. A missed disruption is worse than one email too many.

**API**

`POST /api/subscribe` accepts `allGroups` (boolean) and `groups` (list of service group ids). Without `allGroups` the subscriber receives everything. With `allGroups: true` a list is ignored. With `allGroups: false` the list must hold at least one known group, otherwise the answer is HTTP 400. The page above uses `GET` and `PUT /api/subscription/<token>` with the same two fields. `PUT` answers HTTP 409 for a cancelled subscription. `GET` and `PUT` answer HTTP 403 for a subscription that an administrator manages.

## Subscriber groups

A subscriber group is a named list of subscribers, for example "Management". Create groups under **Notifications → Subscriber groups**, then add a subscriber to one or more groups in the form of the subscriber. The group shows its members.

Subscribers do not see these groups and cannot join them. This is different from the [service group choice](#service-group-choice), which every subscriber makes alone.

Creating, changing and deleting groups needs the right **Subscriber groups** (`subscriber-groups.manage`, by default Admin and Service desk). Seeing and changing the members needs **Subscribers** (`subscribers.manage`, by default Admin only). Give a role both rights if it should fill the groups.

Choose a group under **Notify** in a notification, see [Choosing who is notified](notifications.md#choosing-who-is-notified). Deleting a group also removes it from its members and from drafts.

The groups are at `/api/subscriber-groups`, not public.

**Changed field name:** at `/api/subscribers` the chosen service groups are now in `serviceGroups`. The field `groups` holds the subscriber groups. Adjust scripts that read or write `groups` there. `/api/subscribe` and `/api/subscription/<token>` are unchanged.

## Phone Number Format

SMS phone numbers must include the country code:

- ✅ `+14155551234` (US)
- ✅ `+442071234567` (UK)
- ✅ `+33123456789` (France)
- ❌ `415-555-1234` (missing country code)
- ❌ `(415) 555-1234` (missing country code)

## Approval and confirmation

A new email subscription from the status page needs two steps before notifications are sent:

1. **Address confirmation.** The subscriber receives an email with a link. The link opens a page with a **Confirm** button. Only the click sets **Address confirmed**. The token works once.
2. **Approval.** The operator sets **Approved** on the subscriber. The dashboard shows a notice with the number of subscribers who wait for approval or confirmation and links to the list.

Notifications and the recipient count include only **email** subscribers that are **active**, **approved** and **address confirmed**.

**SMS subscriptions** are accepted only when SMS is set up and enabled (**Configuration → SMS Settings**). Otherwise the status page does not offer SMS and the API answers with 503. An SMS subscriber does not confirm the phone number: the only step is the **approval** by the operator. Until then no SMS is sent to the number, and the subscriber counts as waiting on the dashboard. Check that the number belongs to the person who asked before you approve it. SMS subscribers that existed before this rule were approved by a migration.

To be told about every new request, enter an address under **Configuration → Email Settings → Address for new subscription requests**. It receives the mail "New subscription request on <host>" with a link to the subscriber, for email and for SMS subscriptions. Leave the field empty to send none.

Subscribers created in the admin area are not confirmed by link: set both **Approved** and **Address confirmed** by hand when you trust the address.

## Test records

Subscribers and users have a checkbox **Test record** (Testdatensatz, `isTest`) in the sidebar of the record. It is off by default and is shown as a column in both lists.

The marker changes no behavior: a test subscriber still receives notifications and a test user can still sign in. It only lets you tell test data from real data, for example when an installation is initialized from the cleaned data of a test installation.

- Filter the list by **Test record** to see or delete the marked records.
- Over the API, `where[isTest][equals]=false` returns only the records that are not marked.
- Public sign-ups never set the marker, and anonymous requests cannot read or change it.
- Nothing sets the marker automatically. Mark the records by hand.

## Bulk Operations

To deactivate multiple subscribers:

1. Select subscribers in the list view
2. Use bulk actions to update

## Privacy Considerations

- Store only necessary contact information
- Provide easy unsubscribe options
- Respect unsubscribe requests immediately
- Consider data retention policies
