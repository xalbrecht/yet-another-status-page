import type { Field, GlobalConfig } from 'payload'
import { statusLabelKey, statusLabelKeys, type LabelGroup } from '@/core/labels'
import { rightAccess } from '@/lib/access'
import { TIMEZONE_OPTIONS } from '@/lib/datetime'
import { ta } from '@/lib/i18n/admin'
import { hiddenWithoutRight } from '@/lib/admin-menu'
import { translatorsFor } from '@/lib/i18n/translators'
import { rolesOf, type RoleUser } from '@/lib/roles'
import { isHexColor, themeDefaults } from '@/lib/theme'

// Felder, Spalten und Vorgaben wie im Original v1.0.0 (Issue #456)
const colorField = (name: string, label: string, description: string, defaultValue: string): Field => ({
  name,
  type: 'text',
  label,
  required: true,
  defaultValue,
  validate: (value: unknown) => (typeof value === 'string' && isHexColor(value)) || ta('Use a hex color such as #2563eb'),
  admin: {
    width: '50%',
    description,
    components: { Field: '@/components/admin/ColorField#ColorField' },
  },
})

// Eigene Statusnamen, Felder und Spalten wie im Original v1.0.0 (Issue #458). Ohne Vorgabewert: Ein leeres Feld zeigt
// den Text der Sprachdatei, er steht als Platzhalter im Feld.
const statusLabelTitles: Record<LabelGroup, { title: string; fields: Record<string, string> }> = {
  service: {
    title: ta('Service status'),
    fields: {
      operational: ta('Operational'),
      degraded: ta('Degraded Performance'),
      partial: ta('Partial Outage'),
      major: ta('Major Outage'),
      maintenance: ta('Maintenance'),
    },
  },
  incident: {
    title: ta('Incident state'),
    fields: {
      investigating: ta('Investigating'),
      identified: ta('Identified'),
      monitoring: ta('Monitoring'),
      resolved: ta('Resolved'),
      ongoing: ta('Ongoing'),
    },
  },
  maintenance: {
    title: ta('Maintenance state'),
    fields: {
      upcoming: ta('Scheduled'),
      in_progress: ta('In Progress'),
      completed: ta('Completed'),
      cancelled: ta('Cancelled'),
    },
  },
}

const statusLabelGroup = <G extends LabelGroup>(group: G): Field => ({
  name: group,
  type: 'group',
  label: statusLabelTitles[group].title,
  fields: statusLabelKeys[group].map((key: (typeof statusLabelKeys)[G][number]) => ({
    name: key,
    type: 'text',
    label: statusLabelTitles[group].fields[key],
    admin: { placeholder: translatorsFor().t(statusLabelKey(group, key)) },
  })),
})

export const Settings: GlobalConfig = {
  slug: 'settings',
  label: ta('Site Settings'),
  admin: {
    group: ta('Configuration'),
    // Ohne das Recht zum Ändern gibt es hier nur gesperrte Felder: Menüpunkt und Seite entfallen (Issue #338)
    hidden: hiddenWithoutRight('settings.manage'),
  },
  access: {
    read: () => true,
    update: rightAccess('settings.manage'),
  },
  fields: [
    // Die Reiter sind unbenannt: Feldnamen und Datenstruktur bleiben wie in den früheren Blöcken (Issue #310).
    {
      type: 'tabs',
      tabs: [
        {
          label: ta('General'),
          fields: [
            {
              name: 'siteName',
              type: 'text',
              required: true,
              defaultValue: 'Status Page',
              label: ta('Site Name'),
              admin: {
                description: ta('The name of your organization/site'),
              },
            },
            {
              name: 'siteDescription',
              type: 'textarea',
              label: ta('Site Description'),
              admin: {
                description: ta('A brief description of your status page'),
              },
            },
            {
              name: 'footerText',
              type: 'richText',
              label: ta('Footer Text'),
              admin: {
                description: ta('Text displayed in the footer. Supports bold, italic, underline, and links.'),
              },
            },
            {
              type: 'collapsible',
              label: ta('SEO'),
              admin: {
                initCollapsed: true,
              },
              fields: [
                {
                  name: 'searchIndexing',
                  type: 'checkbox',
                  defaultValue: true,
                  label: ta('Allow search engines to index this site'),
                  admin: {
                    description: ta('When off, every page and the feeds ask search engines not to list them. The site stays reachable for anyone with the address.'),
                  },
                },
                {
                  name: 'metaTitle',
                  type: 'text',
                  label: ta('Meta Title'),
                  admin: {
                    description: ta('Title shown in browser tabs and search results (leave empty to use Site Name)'),
                  },
                },
                {
                  name: 'metaDescription',
                  type: 'textarea',
                  label: ta('Meta Description'),
                  admin: {
                    description: ta('Description shown in search results'),
                  },
                },
                {
                  name: 'historyMetaTitle',
                  type: 'text',
                  label: ta('History Page Meta Title'),
                  admin: {
                    description: ta('Title for the incident history page (use {{date}} for dynamic date)'),
                  },
                },
                {
                  name: 'historyMetaDescription',
                  type: 'textarea',
                  label: ta('History Page Meta Description'),
                  admin: {
                    description: ta('Description for the incident history page (use {{date}} for dynamic date)'),
                  },
                },
              ],
            },
          ],
        },
        {
          label: ta('Start page'),
          fields: [
            {
              name: 'lagebildVariant',
              type: 'select',
              label: ta('Display'),
              defaultValue: 'off',
              options: [
                { label: ta('List (original)'), value: 'off' },
                { label: ta('Situation overview A'), value: 'a' },
                { label: ta('Situation overview B'), value: 'b' },
              ],
              admin: {
                description: ta(
                  'Layout of the start page. "Situation overview A" and "Situation overview B" show the situation overview on the left and boxes for disruptions and maintenance on the right. A shows tiles, a click shows the services with bars. B shows a small bar in every tile. "List (original)" is the simple list without situation overview. The settings below apply to the situation overview (A and B) only. For "List (original)" they are hidden.',
                ),
              },
            },
            {
              name: 'lagebildPeriodDays',
              type: 'select',
              label: ta('Look-back period'),
              defaultValue: '14',
              options: [
                { label: ta('14 days'), value: '14' },
                { label: ta('Month (30 days)'), value: '30' },
                { label: ta('Quarter (90 days)'), value: '90' },
                { label: ta('Half year (180 days)'), value: '180' },
                { label: ta('Year (365 days)'), value: '365' },
              ],
              admin: {
                condition: (data) => data?.lagebildVariant !== 'off',
                description: ta(
                  'Default look-back of the situation overview: restrictions list and availability per service. Visitors can change it on the status page.',
                ),
              },
            },
            {
              name: 'lagebildBarHours',
              type: 'select',
              label: ta('Bar period'),
              defaultValue: '12',
              options: [
                { label: ta('12 hours (5 minutes per stroke)'), value: '12' },
                { label: ta('24 hours (10 minutes per stroke)'), value: '24' },
              ],
              admin: {
                condition: (data) => data?.lagebildVariant !== 'off',
                description: ta(
                  'Default period of the bars in the situation overview. Visitors can change it on the status page.',
                ),
              },
            },
            {
              name: 'statusBoxEntries',
              type: 'number',
              label: ta('Entries per box'),
              defaultValue: 3,
              min: 1,
              max: 10,
              admin: {
                condition: (data) => data?.lagebildVariant !== 'off',
                description: ta(
                  'How many disruptions and maintenances each box on the start page shows. The rest is behind "show more".',
                ),
              },
            },
            {
              name: 'statusBoxContent',
              type: 'select',
              label: ta('Content of the boxes'),
              defaultValue: 'full',
              options: [
                { label: ta('With services and latest update'), value: 'full' },
                { label: ta('Title and time only'), value: 'compact' },
              ],
              admin: {
                condition: (data) => data?.lagebildVariant !== 'off',
              },
            },
            {
              name: 'statusBoxesPlacement',
              type: 'select',
              label: ta('Boxes on narrow screens'),
              defaultValue: 'before',
              options: [
                { label: ta('Before the situation overview'), value: 'before' },
                { label: ta('After the situation overview'), value: 'after' },
              ],
              admin: {
                condition: (data) => data?.lagebildVariant !== 'off',
              },
            },
            {
              name: 'maintenanceTerminalRetentionHours',
              type: 'number',
              defaultValue: 24,
              min: 0,
              label: ta('Maintenance retention (hours)'),
              admin: {
                description:
                  ta('How long completed and cancelled maintenances stay visible on the status page after they enter a terminal state.'),
              },
            },
          ],
        },
        {
          label: ta('Refresh'),
          fields: [
            {
              name: 'autoRefreshMinutes',
              type: 'select',
              label: ta('Reload the page automatically'),
              defaultValue: 'off',
              options: [
                { label: ta('Off'), value: 'off' },
                { label: ta('Every minute'), value: '1' },
                { label: ta('Every 3 minutes'), value: '3' },
                { label: ta('Every 5 minutes'), value: '5' },
                { label: ta('Every 10 minutes'), value: '10' },
              ],
              admin: {
                description: ta(
                  'How often the public page updates itself in the visitor\'s browser. Off: no update, the cache of the situation overview applies (field "Cache of the situation overview" below). Otherwise this interval is also the cache duration and a display below the header shows when the data was calculated. Reloading pauses while a window is open, an input field has focus or the tab is not visible.',
                ),
              },
            },
            {
              name: 'autoRefreshShowInterval',
              type: 'checkbox',
              label: ta('Name the interval in the display'),
              defaultValue: false,
              admin: {
                condition: (data) => Boolean(data?.autoRefreshMinutes) && data.autoRefreshMinutes !== 'off',
                description: ta(
                  'The display below the header shows "As of 10:42". With this option it adds how often the page updates itself ("updates every 5 minutes").',
                ),
              },
            },
            {
              name: 'lagebildCacheMinutes',
              type: 'select',
              label: ta('Cache of the situation overview'),
              options: [
                { label: ta('1 minute'), value: '1' },
                { label: ta('3 minutes'), value: '3' },
                { label: ta('5 minutes'), value: '5' },
                { label: ta('10 minutes'), value: '10' },
              ],
              admin: {
                condition: (data) => data?.lagebildVariant !== 'off' && (!data?.autoRefreshMinutes || data.autoRefreshMinutes === 'off'),
                description: ta(
                  'How long the situation overview is calculated once for all visitors. Empty: 1 minute. A change to a service or group applies immediately regardless.',
                ),
              },
            },
          ],
        },
        {
          label: ta('Appearance'),
          fields: [
            {
              name: 'favicon',
              type: 'upload',
              relationTo: 'media',
              label: ta('Favicon'),
              admin: {
                description: ta('Site favicon (recommended: 32x32 or 64x64 PNG, ICO, or SVG). Leave empty to use default favicon.'),
              },
            },
            {
              name: 'logoLight',
              type: 'upload',
              relationTo: 'media',
              label: ta('Logo (Light Theme)'),
              admin: {
                description: ta('Logo to display on light backgrounds (recommended: SVG or PNG with transparent background)'),
              },
            },
            {
              name: 'logoDark',
              type: 'upload',
              relationTo: 'media',
              label: ta('Logo (Dark Theme)'),
              admin: {
                description: ta('Logo to display on dark backgrounds (recommended: SVG or PNG with transparent background)'),
              },
            },
            {
              type: 'row',
              fields: [
                colorField('accentColor', ta('Accent Color'), ta('Color of links and buttons in light mode.'), themeDefaults.accentColor),
                colorField(
                  'accentColorDark',
                  ta('Accent Color (dark mode)'),
                  ta('Color of links and buttons in dark mode.'),
                  themeDefaults.accentColorDark,
                ),
              ],
            },
            {
              name: 'customCss',
              // Textfeld statt Code-Editor wie im Original: der Editor käme von einem fremden Server (Issue #456)
              type: 'textarea',
              label: ta('Custom CSS'),
              admin: {
                rows: 10,
                style: { fontFamily: 'var(--font-mono)' },
                description: ta(
                  'Added to every public page after the built-in styles. Colors are CSS variables, e.g. :root { --status-operational: 160 84% 39%; }',
                ),
              },
            },
            {
              name: 'statusLabels',
              type: 'group',
              label: ta('Status Labels'),
              admin: {
                description: ta('Own names for the states on public pages and in notifications. Leave a field empty to use the text of the language file. Sentences such as the banner keep their own text.'),
              },
              fields: [statusLabelGroup('service'), statusLabelGroup('incident'), statusLabelGroup('maintenance')],
            },
            {
              name: 'legendPlacement',
              type: 'select',
              label: ta('Place of the legend'),
              defaultValue: 'card',
              options: [
                { label: ta('Card below the banner'), value: 'card' },
                { label: ta('Names visible, explanation collapsible'), value: 'compact' },
                { label: ta('Box in the right column'), value: 'side' },
              ],
              admin: {
                description: ta(
                  'The legend explains the levels of a disruption. "Card below the banner" shows all levels with their explanation. "Names visible, explanation collapsible" needs little space and opens the explanation with a button. "Box in the right column" only exists on the start page with a situation overview. Everywhere else the card is shown.',
                ),
              },
            },
            {
              name: 'legendOnHome',
              type: 'checkbox',
              label: ta('Legend on the start page'),
              defaultValue: true,
            },
            {
              name: 'legendOnIncident',
              type: 'checkbox',
              label: ta('Legend on a single incident'),
              defaultValue: true,
            },
            {
              name: 'legendOnHistory',
              type: 'checkbox',
              label: ta('Legend on the history'),
              defaultValue: true,
              admin: {
                description: ta('Without a tick the legend does not appear on any page.'),
              },
            },
          ],
        },
        {
          label: ta('Localization'),
          fields: [
            {
              name: 'timezone',
              type: 'select',
              label: ta('Timezone'),
              defaultValue: 'UTC',
              options: TIMEZONE_OPTIONS.map((value) => ({ label: value, value })),
              admin: {
                description:
                  ta('Timezone used for public timestamps, history weeks, and admin date pickers. Visitors see this timezone, not their own.'),
              },
            },
            {
              // Datumssprache: das Feld locale, sonst die Datumssprache von DEFAULT_LANGUAGE. Wird nicht gespeichert,
              // sondern beim Lesen berechnet, damit alle Stellen mit resolveDateTimeConfig(settings) (auch im Admin) sie bekommen.
              name: 'dateLocale',
              type: 'text',
              virtual: true,
              admin: { hidden: true, disableBulkEdit: true },
              hooks: {
                afterRead: [({ siblingData }) => (siblingData as { locale?: string | null }).locale || translatorsFor().dateLocale],
              },
            },
            {
              name: 'locale',
              type: 'text',
              label: ta('Locale'),
              admin: {
                description:
                  ta('BCP 47 locale for date and time formatting (e.g. en-US, de-DE, fr-FR). Controls 12-hour vs 24-hour clocks. Empty follows the language of the server (DEFAULT_LANGUAGE).'),
              },
            },
            {
              name: 'weekStartsOn',
              type: 'select',
              label: ta('Week starts on'),
              defaultValue: 'monday',
              options: [
                { label: ta('Monday'), value: 'monday' },
                { label: ta('Sunday'), value: 'sunday' },
              ],
              admin: {
                description:
                  ta('First day of the week for incident history and admin date pickers.'),
              },
            },
          ],
        },
        {
          // Kontakte der Hilfe (Issue #384): Die Hilfe setzt sie an der Markierung `<!-- kontakte -->` einer Seite ein.
          label: ta('Help'),
          fields: [
            {
              name: 'helpContacts',
              type: 'array',
              label: ta('Contacts'),
              labels: { singular: ta('Contact'), plural: ta('Contacts') },
              admin: {
                description: ta(
                  'These contacts appear in the help. Visitors of the status page only see entries with the visibility "Public". Accounts with a role also see entries with the visibility "Internal". The order of the list is the order in the help.',
                ),
                initCollapsed: true,
                components: { RowLabel: '@/components/admin/HelpContactRowLabel#HelpContactRowLabel' },
              },
              // Interne Einträge verlassen den Server nur zu Konten mit Rolle. Die Hilfe liest über die lokale Schnittstelle ohne Zugriffsprüfung.
              access: {
                read: ({ req: { user } }) => rolesOf(user as RoleUser).length > 0,
              },
              fields: [
                {
                  name: 'label',
                  type: 'text',
                  required: true,
                  maxLength: 80,
                  label: ta('Label'),
                  admin: { description: ta('What the contact is for, for example "Report a disruption"') },
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'name',
                      type: 'text',
                      maxLength: 80,
                      label: ta('Name'),
                      admin: { description: ta('Person or office') },
                      validate: (value: unknown, { siblingData }: { siblingData?: Record<string, unknown> }) => {
                        const filled = (v: unknown) => typeof v === 'string' && v.trim() !== ''
                        return filled(value) || filled(siblingData?.email) || filled(siblingData?.phone)
                          ? true
                          : ta('Enter at least a name, an email address or a phone number')
                      },
                    },
                    { name: 'email', type: 'email', label: ta('Email') },
                    { name: 'phone', type: 'text', maxLength: 40, label: ta('Phone') },
                  ],
                },
                {
                  name: 'note',
                  type: 'textarea',
                  maxLength: 200,
                  label: ta('Note'),
                  admin: { description: ta('For example when the contact can be reached') },
                },
                {
                  name: 'visibility',
                  type: 'select',
                  required: true,
                  defaultValue: 'public',
                  label: ta('Visibility'),
                  options: [
                    { label: ta('Public'), value: 'public' },
                    { label: ta('Internal'), value: 'internal' },
                  ],
                  admin: {
                    description: ta('Public: every visitor sees the entry, for general addresses. Internal: only accounts with a role, for persons.'),
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
}
