/**
 * Logik des Dialogs „Rollen und Rechte“ (Issue #326). Reine Funktionen ohne Payload und ohne Texte, damit sie ohne Browser prüfbar sind
 * und Client-Komponenten sie laden dürfen.
 */
import { REQUIRED_RIGHTS, RIGHTS, type Right } from '@/lib/rights'

/** Gruppen der Matrix im Dialog. Die Überschriften stehen in der Oberfläche (`RolesMatrixView.tsx`). Jedes Recht steht in genau einer Gruppe. */
export const RIGHT_GROUPS: ReadonlyArray<{ key: 'incidents' | 'reports' | 'services' | 'system'; rights: readonly Right[] }> = [
  { key: 'incidents', rights: ['incidents.read', 'incidents.write', 'maintenances.read', 'maintenances.write', 'templates.manage', 'notifications.manage'] },
  { key: 'reports', rights: ['report.view', 'report.send', 'statuslog.read'] },
  { key: 'services', rights: ['services.read', 'services.write', 'services.shortcode.write', 'subscribers.manage', 'subscriber-groups.manage', 'groups.assign'] },
  { key: 'system', rights: ['users.manage', 'media.manage', 'settings.manage', 'report-settings.manage', 'ticker.manage', 'system.info', 'statuslog.rebuild'] },
]

const MAX_ID = 40

/** Kennung aus dem Namen: Kleinbuchstaben, Ziffern und Bindestrich, wie das Muster der Sammlung `roles`. */
export function slugifyRoleId(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_ID)
    .replace(/-+$/g, '')
}

export type NewRoleCheck = { ok: true; id: string } | { ok: false; error: 'empty' } | { ok: false; error: 'taken'; id: string }

/** Prüft den Namen einer neuen Rolle: nicht leer, Kennung noch frei. */
export function validateNewRole(name: string, existingIds: readonly string[]): NewRoleCheck {
  const id = slugifyRoleId(name.trim())
  if (!id) return { ok: false, error: 'empty' }
  if (existingIds.includes(id)) return { ok: false, error: 'taken', id }
  return { ok: true, id }
}

export type RoleDraft = { id: string; name: string; rights: readonly string[] }

/**
 * Geänderte Rollen zwischen Ausgangsstand und Entwurf. Die Rolle Admin ist fest und fehlt immer. Die Reihenfolge der Rechte zählt nicht.
 * `rightCount` ist die Zahl der Rechte, die in den geänderten Rollen dazukamen oder wegfielen.
 */
export function diffRoles(base: readonly RoleDraft[], draft: readonly RoleDraft[]): { changes: RoleDraft[]; rightCount: number } {
  const before = new Map(base.map((role) => [role.id, role]))
  const changes: RoleDraft[] = []
  let rightCount = 0
  for (const role of draft) {
    if (role.id === 'admin') continue
    const old = before.get(role.id)
    if (!old) continue
    const a = new Set(old.rights)
    const b = new Set(role.rights)
    const moved = [...a].filter((right) => !b.has(right)).length + [...b].filter((right) => !a.has(right)).length
    if (moved > 0 || old.name !== role.name) changes.push({ id: role.id, name: role.name, rights: [...role.rights] })
    rightCount += moved
  }
  return { changes, rightCount }
}

/**
 * Schaltet ein Recht ein oder aus. Einschalten nimmt die Pflichtrechte mit (`REQUIRED_RIGHTS`), Ausschalten nimmt die Rechte mit,
 * die das ausgeschaltete voraussetzen (`users.manage` aus nimmt `groups.assign` mit).
 */
export function withRequiredRights(rights: readonly string[], toggled: Right, on: boolean): string[] {
  const next = new Set(rights)
  if (on) {
    next.add(toggled)
    for (const required of REQUIRED_RIGHTS[toggled] ?? []) next.add(required)
  } else {
    next.delete(toggled)
    for (const right of RIGHTS) if (REQUIRED_RIGHTS[right]?.includes(toggled)) next.delete(right)
  }
  return [...next]
}
