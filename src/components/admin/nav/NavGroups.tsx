import React from 'react'
import { NavGroup } from '@payloadcms/ui'
import type { Payload } from 'payload'
import { adminMenuVisibility } from '@/lib/admin-menu'
import { ta } from '@/lib/i18n/admin'
import { getTranslators } from '@/lib/i18n/server'
import { loadHelpIndex, visiblePages } from '@/lib/help/store'
import { matrixFor } from '@/lib/rights-store'
import type { RoleUser } from '@/lib/roles'
import { NavItem } from './NavItem'

type NavProps = { user?: RoleUser & { id?: number | string; collection?: string }; payload: Payload }

/** Zustand der Gruppen (offen oder zu), den Payload je Benutzer in den Einstellungen des Benutzers speichert. */
async function openState(payload: Payload, user: NavProps['user']): Promise<Record<string, { open?: boolean } | undefined>> {
  if (!user?.id) return {}
  const result = await payload.find({
    collection: 'payload-preferences',
    depth: 0,
    limit: 1,
    pagination: false,
    overrideAccess: true,
    where: { and: [{ key: { equals: 'nav' } }, { 'user.relationTo': { equals: user.collection ?? 'users' } }, { 'user.value': { equals: user.id } }] },
  })
  return (result.docs[0]?.value as { groups?: Record<string, { open?: boolean }> } | undefined)?.groups ?? {}
}

/** Gruppe „Verfügbarkeit“ im Menü. Die Reihenfolge im Menü setzt `custom.scss`. */
export const AvailabilityNavGroup: React.FC<NavProps> = async ({ user, payload }) => {
  const visible = adminMenuVisibility(user, { matrix: await matrixFor({ payload }) })
  if (!visible.availability) return null
  const label = ta('Availability')
  const groups = await openState(payload, user)
  return (
    <div className="nav-custom nav-custom--availability">
      <NavGroup label={label} isOpen={groups[label]?.open}>
        <NavItem id="nav-availability-report" href="/admin/verfuegbarkeitsbericht">{ta('Availability report')}</NavItem>
        {visible.reportSettings && (
          <NavItem id="nav-availability-settings" href="/admin/globals/availability-settings">{ta('Availability report settings')}</NavItem>
        )}
      </NavGroup>
    </div>
  )
}

/** Gruppe „Hilfsfunktionen“, standardmäßig zugeklappt. Fehlt, wenn kein Punkt darin sichtbar ist. */
export const HelpersNavGroup: React.FC<NavProps> = async ({ user, payload }) => {
  const visible = adminMenuVisibility(user, { matrix: await matrixFor({ payload }) })
  if (!visible.helpers) return null
  const label = ta('Helper functions')
  const groups = await openState(payload, user)
  return (
    <div className="nav-custom nav-custom--helpers">
      <NavGroup label={label} isOpen={groups[label]?.open ?? false}>
        {visible.statusLog && <NavItem id="nav-service-status-events" href="/admin/collections/service-status-events">{ta('Status log')}</NavItem>}
        {visible.recompute && <NavItem id="nav-recompute" href="/admin/protokoll-pflege">{ta('Recalculate old incidents')}</NavItem>}
      </NavGroup>
    </div>
  )
}

/** Gruppe „Hilfe“ (Issue #367). Fehlt, wenn das Konto keine Admin-Hilfeseite sehen darf (keine Rolle, kein Recht oder kein Hilfeordner). */
export const HelpNavGroup: React.FC<NavProps> = async ({ user, payload }) => {
  if (!user) return null
  const viewer = { kind: 'user' as const, user, matrix: await matrixFor({ payload }) }
  const pages = visiblePages(await loadHelpIndex(getTranslators().lang), 'admin', viewer)
  if (pages.length === 0) return null
  const label = ta('Help')
  const groups = await openState(payload, user)
  return (
    <div className="nav-custom nav-custom--help">
      <NavGroup label={label} isOpen={groups[label]?.open ?? false}>
        <NavItem id="nav-help" href="/admin/help">{ta('Manual and FAQ')}</NavItem>
      </NavGroup>
    </div>
  )
}
