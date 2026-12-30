import React from 'react'
import type { ListViewServerProps } from 'payload'
import { notFound } from 'next/navigation'
import { Gutter } from '@payloadcms/ui'
import { ROLE_ADMIN, hasRole, type RoleUser } from '@/lib/roles'
import { codeOverview } from '@/lib/short-code-history'
import { ShortCodeList } from './ShortCodeList'
import './ShortCode.scss'

/** Listenansicht der Sammlung `short-code-entries` (Issue #421): je Kürzel Träger, Verlauf und Freigabe. Nur für Admin. */
export async function ShortCodeListAdminView({ payload, user }: ListViewServerProps) {
  if (!user) return null
  if (!hasRole(user as RoleUser, ROLE_ADMIN)) notFound()

  const [entries, services] = await Promise.all([
    payload.find({ collection: 'short-code-entries', pagination: false, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'services', pagination: false, depth: 0, overrideAccess: true, select: { name: true, shortCode: true } }),
  ])
  const codes = codeOverview(
    entries.docs.map((doc) => ({
      id: doc.id,
      code: doc.code,
      action: doc.action,
      serviceId: doc.service ?? null,
      serviceName: doc.serviceName ?? '',
      userName: doc.userName ?? '',
      createdAt: doc.createdAt,
    })),
    services.docs,
  )

  return (
    <Gutter>
      <ShortCodeList codes={codes} />
    </Gutter>
  )
}
