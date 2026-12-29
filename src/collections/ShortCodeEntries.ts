import type { Access, CollectionConfig } from 'payload'
import { ta } from '@/lib/i18n/admin'
import { ROLE_ADMIN, hasRole, type RoleUser } from '@/lib/roles'

const adminOnly: Access = ({ req: { user } }) => hasRole(user as RoleUser, ROLE_ADMIN)
const never: Access = () => false

/**
 * Protokoll der Kürzel (Issue #421), zugleich die Sperrliste. Zeilen entstehen nur in `short-code-store.ts` und werden
 * nie geändert oder gelöscht. `service` ist bewusst keine Beziehung: Die Zeile übersteht das Löschen des Dienstes.
 */
export const ShortCodeEntries: CollectionConfig = {
  slug: 'short-code-entries',
  labels: { singular: ta('Short code entry'), plural: ta('Short codes') },
  admin: {
    useAsTitle: 'code',
    defaultColumns: ['code', 'serviceName', 'action', 'userName', 'createdAt'],
    group: ta('Status'),
    hidden: ({ user }) => !hasRole(user as RoleUser, ROLE_ADMIN),
    // Die Listenansicht zeigt je Kürzel Träger, Verlauf und Freigabe
    components: { views: { list: { Component: '@/components/admin/short-code#ShortCodeListAdminView' } } },
  },
  access: { read: adminOnly, create: never, update: never, delete: never },
  fields: [
    { name: 'code', type: 'text', required: true, index: true, label: ta('Short code') },
    { name: 'service', type: 'number', index: true, label: ta('Service number') },
    { name: 'serviceName', type: 'text', label: ta('Service Name') },
    {
      name: 'action',
      type: 'select',
      required: true,
      label: ta('Action'),
      options: [
        { label: ta('Assigned'), value: 'assigned' },
        { label: ta('Removed'), value: 'removed' },
        { label: ta('Released'), value: 'released' },
      ],
    },
    { name: 'userId', type: 'number', label: ta('User number') },
    { name: 'userName', type: 'text', label: ta('User') },
  ],
}
