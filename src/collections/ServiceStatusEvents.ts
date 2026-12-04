import type { CollectionConfig } from 'payload'
import { rightAccess, statusEventsRead } from '@/lib/access'
import { ta } from '@/lib/i18n/admin'
import { invalidateLagebild } from '@/lib/lagebild-invalidate'
import { serviceStatusOptions } from './Services'

/**
 * Protokoll der Zustandsänderungen von Diensten.
 * Einträge entstehen ausschließlich automatisch (Hook an der Collection „Dienste“).
 * Das Lagebild berechnet daraus die Balken und die 14-Tage-Übersicht.
 */
export const ServiceStatusEvents: CollectionConfig = {
  slug: 'service-status-events',
  labels: {
    singular: ta('Status log entry'),
    plural: ta('Status log'),
  },
  admin: {
    useAsTitle: 'changedAt',
    defaultColumns: ['service', 'status', 'changedAt'],
    // Der Menüpunkt steht in der Gruppe „Hilfsfunktionen“ (src/components/admin/nav/NavGroups.tsx). `group: false` lässt ihn nur im Standardmenü weg, mit `hidden: true` wäre die Seite „nicht gefunden“
    group: false,
    description: ta('Automatic log of service status changes. Used for the situation overview.'),
  },
  defaultSort: '-changedAt',
  hooks: {
    afterChange: [
      ({ doc }) => {
        invalidateLagebild()
        return doc
      },
    ],
    afterDelete: [
      ({ doc }) => {
        invalidateLagebild()
        return doc
      },
    ],
  },
  access: {
    read: statusEventsRead(),
    // Einträge werden nur vom System angelegt (Local API umgeht diese Regeln)
    create: () => false,
    update: () => false,
    delete: rightAccess('statuslog.rebuild'),
  },
  fields: [
    {
      name: 'service',
      type: 'relationship',
      relationTo: 'services',
      required: true,
      index: true,
      label: ta('Service'),
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      options: [...serviceStatusOptions],
      label: ta('Status'),
    },
    {
      name: 'changedAt',
      type: 'date',
      required: true,
      index: true,
      defaultValue: () => new Date().toISOString(),
      label: ta('Changed at'),
    },
    {
      // „reconstructed“: aus Vorfällen nachgerechnet, „operation“: im Betrieb entstanden
      name: 'source',
      type: 'select',
      required: true,
      defaultValue: 'operation',
      label: ta('Source'),
      options: [
        { label: ta('Operation'), value: 'operation' },
        { label: ta('Reconstructed from incidents'), value: 'reconstructed' },
      ],
      access: { create: () => false, update: () => false },
      admin: { readOnly: true },
    },
  ],
}
