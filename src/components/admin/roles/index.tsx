import React from 'react'
import type { ListViewServerProps } from 'payload'
import { notFound } from 'next/navigation'
import { Gutter } from '@payloadcms/ui'
import { RIGHTS, SCOPED_RIGHTS } from '@/lib/rights'
import { rightDescription, rightLabel } from '@/lib/rights-text'
import { BUILT_IN_ROLES, ROLE_ADMIN, hasRole, type RoleUser } from '@/lib/roles'
import { RolesEditor } from './RolesEditor'
import type { RightRow, RoleColumn } from './RolesMatrixView'
import './roles.scss'

/**
 * Listenansicht der Sammlung `roles` (Payload setzt sie in sein Gerüst mit Menü): der Dialog „Rollen und Rechte“ (Issue #326). Nur für Admin, alle anderen bekommen „nicht gefunden“.
 * Reihenfolge der Spalten: die Grundrollen, danach die eigenen Rollen nach Name.
 */
export async function RolesAdminView({ payload, user }: ListViewServerProps) {
  if (!user) return null
  if (!hasRole(user as RoleUser, ROLE_ADMIN)) notFound()

  const found = await payload.find({ collection: 'roles', limit: 200, depth: 0, pagination: false, sort: 'name', overrideAccess: true })
  const order = (id: string) => {
    const index = (BUILT_IN_ROLES as readonly string[]).indexOf(id)
    return index === -1 ? BUILT_IN_ROLES.length : index
  }
  const docs = [...found.docs].sort((a, b) => order(String(a.id)) - order(String(b.id)) || String(a.name).localeCompare(String(b.name)))

  const roles: RoleColumn[] = []
  for (const doc of docs) {
    const id = String(doc.id)
    const users = await payload.count({ collection: 'users', where: { roles: { equals: id } }, overrideAccess: true })
    roles.push({
      id,
      name: String(doc.name),
      // Rechte außerhalb des Katalogs (ein Recht fiel weg) zeigt der Dialog nicht, sie fallen beim Speichern der Rolle heraus
      rights: Array.isArray(doc.rights) ? doc.rights.filter((right): right is string => typeof right === 'string' && (RIGHTS as readonly string[]).includes(right)) : [],
      users: users.totalDocs,
      fixed: id === ROLE_ADMIN,
      builtIn: (BUILT_IN_ROLES as readonly string[]).includes(id),
    })
  }
  const rights: RightRow[] = RIGHTS.map((id) => ({ id, label: rightLabel(id), description: rightDescription(id), scoped: SCOPED_RIGHTS.has(id) }))

  return (
    <Gutter>
      <RolesEditor rights={rights} roles={roles} />
    </Gutter>
  )
}
