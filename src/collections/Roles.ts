import type { Access, CollectionConfig } from 'payload'
import { ta } from '@/lib/i18n/admin'
import { RIGHTS } from '@/lib/rights'
import { clearMatrixCache } from '@/lib/rights-store'
import { BUILT_IN_ROLES, ROLE_ADMIN, hasRole, rolesOf, type RoleUser } from '@/lib/roles'

/** Rollen definiert nur der Admin: Wer sie ändern darf, könnte der eigenen Rolle alle Rechte geben. */
const adminOnly: Access = ({ req: { user } }) => hasRole(user as RoleUser, ROLE_ADMIN)

/** Kennung: Kleinbuchstaben, Ziffern und Bindestrich, wie ein Slug. Sie steht an den Benutzern und lässt sich nicht ändern. */
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/

/**
 * Rollen (Issue #323). Eine Rolle ist ein Satz von Rechten aus dem Katalog in `rights.ts`. Die Kennung der Rolle ist ihre `id`,
 * dadurch bleiben die Werte `admin`, `servicedesk` und `produktmanager` an den Benutzern unverändert.
 * Die Sammlung hat noch keinen Dialog und steht nicht im Menü (Stufe 3 von #314).
 */
export const Roles: CollectionConfig = {
  slug: 'roles',
  labels: { singular: ta('Role'), plural: ta('Roles') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'id'],
    // Nur den Menüeintrag weglassen: `hidden: true` macht die Seite zum 404
    group: false,
  },
  access: {
    // Jede Rolle des Admin-Bereichs liest die Rollen (Verweis am Benutzer), anonym nichts
    read: ({ req: { user } }) => rolesOf(user as RoleUser).length > 0,
    create: adminOnly,
    update: adminOnly,
    delete: adminOnly,
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc, operation }) => {
        if (operation === 'update' && originalDoc?.id === ROLE_ADMIN) throw new Error(ta('The admin role cannot be changed.'))
        return data
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        if ((BUILT_IN_ROLES as readonly string[]).includes(String(id))) throw new Error(ta('The built-in roles cannot be deleted.'))
        const used = await req.payload.count({ collection: 'users', where: { roles: { equals: id } }, overrideAccess: true, req })
        if (used.totalDocs > 0) throw new Error(ta('The role is still assigned to users.'))
        // Die Zuweisung eines Gruppenbereichs verweist ebenfalls auf die Rolle (Pflichtfeld): sonst scheitert die Datenbank ohne Meldung
        const scoped = await req.payload.count({ collection: 'users', where: { 'assignments.role': { equals: id } }, overrideAccess: true, req })
        if (scoped.totalDocs > 0) throw new Error(ta('The role is still assigned to users.'))
      },
    ],
    afterChange: [
      ({ doc }) => {
        clearMatrixCache()
        return doc
      },
    ],
    afterDelete: [
      ({ doc }) => {
        clearMatrixCache()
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
      name: 'rights',
      type: 'text',
      hasMany: true,
      label: ta('Rights'),
      validate: (value: unknown) => {
        const unknown = (Array.isArray(value) ? value : []).filter((right) => typeof right !== 'string' || !(RIGHTS as readonly string[]).includes(right))
        return unknown.length === 0 ? true : `${ta('Unknown right')}: ${unknown.join(', ')}`
      },
      admin: { description: ta('Identifiers from the rights catalog. The admin role always has all rights') },
    },
  ],
}
