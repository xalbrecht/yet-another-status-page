import type { GlobalConfig } from 'payload'
import { ta } from '@/lib/i18n/admin'
import { rightAccess } from '@/lib/access'

/**
 * Einstellungen des Verfügbarkeitsberichts (Issue #312): Zielwert, Darstellung und die Regeln, die alte Störungen
 * einordnen. Die Felder standen in den Website-Einstellungen, die jeder angemeldete Benutzer lesen darf. Der Bericht
 * und die Nachrechnung lesen das Global über die lokale Schnittstelle. Der Menüpunkt steht in der Gruppe
 * „Verfügbarkeit“ (`NavGroups.tsx`), deshalb steht es nicht im Standardmenü (`group: false`). `hidden: true` wäre falsch: Payload liefert die Seite dann als „nicht gefunden“.
 */
export const AvailabilityReportSettings: GlobalConfig = {
  slug: 'availability-settings',
  label: ta('Availability report settings'),
  admin: {
    group: false,
  },
  access: {
    read: rightAccess('report-settings.manage'),
    update: rightAccess('report-settings.manage'),
  },
  fields: [
    {
      name: 'availabilityTarget',
      type: 'number',
      label: ta('Availability target (%)'),
      defaultValue: 99,
      min: 0,
      max: 100,
      admin: {
        description: ta(
          'Applies to all services until a group or a service has its own value. Used by the availability report.',
        ),
      },
    },
    {
      name: 'reportHeatEndedStyle',
      type: 'select',
      label: ta('Ended services in the heat map'),
      defaultValue: 'label',
      options: [
        { label: ta('Grey row title with note'), value: 'label' },
        { label: ta('Hatching only'), value: 'hatch' },
      ],
      admin: {
        description: ta(
          'Group sheet of the availability report. Months in which a service has no value, before its start or after its end, are always hatched. "Grey row title with note" also greys the row title of an ended service and adds the note "ended on ...".',
        ),
      },
    },
    {
      name: 'reportSheetActiveStyle',
      type: 'select',
      label: ta('Active marks in the group sheet'),
      defaultValue: 'marks',
      options: [
        { label: ta('Two fields in every row'), value: 'marks' },
        { label: ta('Note only where it differs'), value: 'hints' },
      ],
      admin: {
        description: ta(
          'Block "Services of the group, weakest first" of the group sheet. "Two fields in every row" shows "Active in the report period" and "Active today" as in the table of services. "Note only where it differs" shows a note only for services that were not active in the period or have ended.',
        ),
      },
    },
    {
      name: 'recalculateLink',
      type: 'ui',
      admin: {
        components: {
          Field: '@/components/admin/availability-settings/RecalculateLink#RecalculateLink',
        },
      },
    },
    {
      name: 'classificationRules',
      type: 'array',
      label: ta('Classify old incidents automatically'),
      labels: { singular: ta('Rule'), plural: ta('Rules') },
      admin: {
        description: ta(
          'For the time before the status log, these rules read the title and the text of an old incident and decide how it counts in the availability report. They apply from top to bottom, the first matching rule decides. Upper and lower case do not matter. A classification set by hand on an incident always applies. New incidents are not affected. Changed rules take effect when the reconstruction is started under "Recalculate old incidents". Without rules every old incident counts as a partial outage that is not clearly classified.',
        ),
        initCollapsed: false,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'field',
              type: 'select',
              required: true,
              defaultValue: 'title',
              label: ta('Searches in'),
              options: [
                { label: ta('Title'), value: 'title' },
                { label: ta('Text of the updates'), value: 'updates' },
              ],
            },
            {
              name: 'match',
              type: 'select',
              required: true,
              defaultValue: 'contains',
              label: ta('Condition'),
              options: [
                { label: ta('contains'), value: 'contains' },
                { label: ta('starts with'), value: 'starts' },
              ],
            },
            {
              name: 'classification',
              type: 'select',
              required: true,
              defaultValue: 'partial',
              label: ta('Counts as'),
              options: [
                { label: ta('Maintenance'), value: 'maintenance' },
                { label: ta('No impact'), value: 'none' },
                { label: ta('Degraded Performance'), value: 'degraded' },
                { label: ta('Partial Outage'), value: 'partial' },
                { label: ta('Major Outage'), value: 'major' },
              ],
            },
          ],
        },
        {
          name: 'words',
          type: 'text',
          required: true,
          label: ta('Words'),
          admin: {
            description: ta('Words or phrases, separated by commas. One of them is enough.'),
          },
        },
      ],
    },
  ],
}
