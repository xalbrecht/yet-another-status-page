import type { GlobalConfig } from 'payload'
import { ta } from '@/lib/i18n/admin'
import { rightAccess } from '@/lib/access'

/**
 * Wartungsmodus und eigene Statusmeldung (Issue #311). Beides greift in die ganze öffentliche Statusseite ein
 * und gehört deshalb nur in die Hand des Administrators. Die Felder standen vorher in den Website-Einstellungen,
 * die jeder angemeldete Benutzer lesen darf. Die Statusseite liest das Global über die lokale Schnittstelle.
 */
export const StatusMessage: GlobalConfig = {
  slug: 'status-message',
  label: ta('Status message'),
  admin: {
    group: ta('Status'),
  },
  access: {
    read: rightAccess('report-settings.manage'),
    update: rightAccess('report-settings.manage'),
  },
  fields: [
    {
      name: 'maintenanceModeEnabled',
      type: 'checkbox',
      defaultValue: false,
      label: ta('Enable Maintenance Mode'),
      admin: {
        description: ta(
          'Shows the maintenance notice on the whole status page and overrides the status of all services. Applies to the status page as a whole, not to the maintenance of single services.',
        ),
      },
    },
    {
      name: 'customStatusMessage',
      type: 'textarea',
      label: ta('Custom Status Message'),
      admin: {
        description: ta('Replaces the text of the status banner. Leave empty to restore the automatic message.'),
      },
    },
  ],
}
