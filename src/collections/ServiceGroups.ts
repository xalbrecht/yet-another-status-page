import type { CollectionConfig } from 'payload'
import { rightAccess, serviceGroupsRead } from '@/lib/access'
import { refusal } from '@/lib/api-refusal'
import { ta } from '@/lib/i18n/admin'
import { clearAreaCache } from '@/lib/areas-store'
import { DEFAULT_GROUP_ICON } from '@/lib/group-icons'
import { groupIconOptions } from '@/lib/group-icon-options'
import { invalidateLagebild } from '@/lib/lagebild-invalidate'

export const ServiceGroups: CollectionConfig = {
  slug: 'service-groups',
  labels: { singular: ta('Service Group'), plural: ta('Service Groups') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'updatedAt'],
    group: ta('Status'),
  },
  orderable: true,
  access: {
    read: serviceGroupsRead,
    create: rightAccess('services.write'),
    update: rightAccess('services.write'),
    delete: rightAccess('services.write'),
  },
  hooks: {
    // Name, Symbol und Reihenfolge der Gruppen stehen im zwischengespeicherten Lagebild
    afterChange: [
      ({ doc }) => {
        invalidateLagebild()
        // Eine Gruppe ändert die Bereiche nicht, aber ihr Löschen entfernt sie dort: Karte der Bereiche neu laden
        clearAreaCache()
        return doc
      },
    ],
    // Der Fremdschlüssel der Dienste steht auf „ON DELETE SET NULL“, die Spalte ist aber NOT NULL. Ohne diese Prüfung scheitert
    // das Löschen einer Gruppe mit Diensten in der Datenbank (HTTP 500), und der Admin-Bereich zeigt keinen Grund.
    beforeDelete: [
      async ({ id, req }) => {
        const { totalDocs } = await req.payload.count({
          collection: 'services',
          where: { group: { equals: id } },
          req,
        })
        if (totalDocs > 0) {
          throw refusal(ta('The group still contains services. Move or delete the services first'))
        }
      },
    ],
    // Abonnenten, deren letzte gewählte Gruppe gelöscht wird, hätten sonst keine Gruppe mehr und erhielten nichts:
    // Sie gelten danach als „alle Dienstgruppen“. Die Verknüpfungszeilen löscht die Datenbank mit. Ohne Zustand zwischen
    // den Hooks: Eine Sammellöschung startet die Hooks aller Gruppen gleichzeitig.
    afterDelete: [
      async ({ doc, req }) => {
        await req.payload.update({
          collection: 'subscribers',
          where: { and: [{ allGroups: { equals: false } }, { serviceGroups: { exists: false } }] },
          data: { allGroups: true },
          req,
        })
        invalidateLagebild()
        // Die Datenbank entfernt die Gruppe auch aus den Bereichen: Karte der Bereiche neu laden
        clearAreaCache()
        return doc
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      label: ta('Group Name'),
    },
    {
      name: 'slug',
      type: 'text',
      label: ta('Slug'),
      required: true,
      unique: true,
      admin: {
        description: ta('URL-friendly identifier (e.g., "core-infrastructure")'),
      },
      hooks: {
        beforeValidate: [
          ({ value, data }) => {
            if (!value && data?.name) {
              return data.name
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/(^-|-$)/g, '')
            }
            return value
          },
        ],
      },
    },
    {
      name: 'description',
      type: 'textarea',
      label: ta('Description'),
      admin: {
        description: ta('Optional description for this service group'),
      },
    },
    {
      name: 'icon',
      type: 'select',
      label: ta('Icon'),
      defaultValue: DEFAULT_GROUP_ICON,
      options: [...groupIconOptions],
      admin: {
        description: ta('Icon for this group in the situation overview on the status page'),
        components: {
          // Raster aller Symbole mit Namen statt einer Auswahlliste
          Field: '@/components/admin/group-icon-field/GroupIconField#GroupIconField',
        },
      },
    },
    {
      // Zielwert der Gruppe. Noch ohne Eingabe im Admin, leer = erbt vom Gesamtzielwert.
      name: 'availabilityTarget',
      type: 'number',
      label: ta('Availability target (%)'),
      min: 0,
      max: 100,
      admin: { hidden: true },
    },
  ],
}
