import type { Access, CollectionConfig } from 'payload'
import { ta } from '@/lib/i18n/admin'
import { refusal } from '@/lib/api-refusal'
import { clearAreaCache } from '@/lib/areas-store'
import { AREA_ALL, ROLE_ADMIN, hasRole, rolesOf, type RoleUser } from '@/lib/roles'

/** Bereiche pflegt nur der Admin: Wer sie ändert, ändert, was andere sehen dürfen. */
const adminOnly: Access = ({ req: { user } }) => hasRole(user as RoleUser, ROLE_ADMIN)

/** Kennung: Kleinbuchstaben, Ziffern und Bindestrich, wie ein Slug. Sie steht an den Benutzern und lässt sich nicht ändern. */
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/

/**
 * Bereiche (Issue #328, Stufe 4a von #314). Ein Bereich ist ein benannter Satz von Dienstgruppen. Benutzer bekommen je Rolle
 * Bereiche (`users.assignments`), `scopeOf` löst sie zu Dienstgruppen auf. Der feste Bereich „Gesamt“ (`all`) umfasst immer
 * alle Dienstgruppen, auch künftige: Seine Zeile gibt es nur, damit die Zuweisung darauf verweisen kann, ihre Gruppen zählen nicht.
 */
export const Areas: CollectionConfig = {
  slug: 'areas',
  labels: { singular: ta('Area'), plural: ta('Areas') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'id', 'groups'],
    group: ta('Admin'),
    // Menüpunkt und Seite nur für Admin: für alle anderen ist die Seite „nicht gefunden“
    hidden: ({ user }) => !hasRole(user as RoleUser, ROLE_ADMIN),
  },
  access: {
    // Jede Rolle des Admin-Bereichs liest die Bereiche (Verweis am Benutzer), anonym nichts
    read: ({ req: { user } }) => rolesOf(user as RoleUser).length > 0,
    create: adminOnly,
    update: adminOnly,
    delete: adminOnly,
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc, operation, req }) => {
        if (operation === 'update' && originalDoc?.id === AREA_ALL) throw refusal(ta('The area “Gesamt” cannot be changed.'))
        // Die Zeile „Gesamt“ legt nur das System an (ohne Benutzer, beim Start)
        if (operation === 'create' && data?.id === AREA_ALL && req?.user) throw refusal(ta('The area “Gesamt” cannot be changed.'))
        return data
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        if (String(id) === AREA_ALL) throw refusal(ta('The area “Gesamt” cannot be deleted.'))
        // Payload lässt nach `assignments: []` den Verweis in der Verweistabelle stehen, die Abfrage allein findet dann einen
        // Benutzer ohne Zuweisung. Deshalb die Treffer gegen die gespeicherten Zuweisungen prüfen.
        const { docs } = await req.payload.find({ collection: 'users', where: { 'assignments.areas': { equals: id } }, pagination: false, depth: 0, overrideAccess: true, req })
        const carries = (docs as { assignments?: { areas?: (string | { id: string })[] | null }[] | null }[]).some((user) =>
          (user.assignments ?? []).some((assignment) => (assignment.areas ?? []).some((ref) => (typeof ref === 'object' ? ref.id : ref) === String(id))),
        )
        if (carries) throw refusal(ta('The area is still assigned to users.'))
      },
    ],
    afterChange: [
      ({ doc }) => {
        clearAreaCache()
        return doc
      },
    ],
    afterDelete: [
      ({ doc }) => {
        clearAreaCache()
        return doc
      },
    ],
  },
  fields: [
    {
      name: 'id',
      type: 'text',
      required: true,
      label: ta('Identifier'),
      validate: (value: string | null | undefined) => (typeof value === 'string' && ID_PATTERN.test(value) ? true : ta('Use lowercase letters, digits and hyphens, up to 40 characters.')),
    },
    { name: 'name', type: 'text', required: true, label: ta('Name') },
    {
      name: 'groups',
      type: 'relationship',
      relationTo: 'service-groups',
      hasMany: true,
      label: ta('Service groups'),
      validate: (value: unknown, { id, data }: { id?: unknown; data?: { id?: unknown } }) => {
        if (id === AREA_ALL || data?.id === AREA_ALL) return true
        return Array.isArray(value) && value.length > 0 ? true : ta('Choose at least one service group')
      },
      admin: { description: ta('The service groups of this area. A change applies to everyone who has the area, other instances of the application within 10 seconds') },
    },
  ],
}
