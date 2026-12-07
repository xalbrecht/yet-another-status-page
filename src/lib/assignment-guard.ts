/**
 * Bereichsadmin (Issue #335): Prüfung einer Änderung der Zuweisungen (`users.assignments`) durch einen Nicht-Admin. Reine Funktionen
 * ohne Payload, damit sich die Regeln als Tabelle testen lassen. Der Hook der Sammlung `users` ruft sie auf und übersetzt das
 * Ergebnis in eine Meldung.
 */
import { mayChangeAccount, scopeOf, can, type RightMatrix } from '@/lib/rights'
import { AREA_ALL, ROLE_ADMIN, areaIdOf, hasRole, roleIdOf, rolesOf, type AreaMap, type Assignment, type RoleUser } from '@/lib/roles'

export type AssignmentRefusal = 'no-right' | 'own-account' | 'role-not-held' | 'unknown-area' | 'area-outside-scope' | 'account-protected'

type Account = RoleUser & { id?: number | string }

/** Je Rolle die Vereinigung der Bereichskennungen aller Zeilen. Zeilen ohne Rolle und Rollen ohne Bereich fallen weg. */
export function assignmentsByRole(list: readonly Assignment[] | null | undefined): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>()
  for (const assignment of list ?? []) {
    const role = roleIdOf(assignment.role)
    if (!role) continue
    const set = map.get(role) ?? new Set<string>()
    for (const ref of assignment.areas ?? []) {
      const id = areaIdOf(ref)
      if (id !== null) set.add(id)
    }
    map.set(role, set)
  }
  for (const [role, set] of map) if (set.size === 0) map.delete(role)
  return map
}

/** Hat jede Zeile eine Rolle und jeder Bereich eine Kennung als Text (oder als Dokument mit Text-`id`)? */
function isReadable(list: readonly Assignment[] | null | undefined): boolean {
  return (list ?? []).every((assignment) => {
    const role = roleIdOf(assignment?.role)
    if (typeof role !== 'string' || role === '') return false
    return (assignment.areas ?? []).every((ref) => typeof areaIdOf(ref) === 'string')
  })
}

/** Je Rolle die Bereiche, die in genau einer der beiden Seiten stehen. Rollen ohne Unterschied fehlen. */
function changedAreas(before: Map<string, Set<string>>, after: Map<string, Set<string>>): Map<string, string[]> {
  const changed = new Map<string, string[]>()
  for (const role of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(role) ?? new Set<string>()
    const b = after.get(role) ?? new Set<string>()
    const moved = [...a].filter((id) => !b.has(id)).concat([...b].filter((id) => !a.has(id)))
    if (moved.length > 0) changed.set(role, moved)
  }
  return changed
}

/**
 * Darf `actor` die Zuweisungen von `target` auf `next` setzen? `null`: ja. Sonst der erste verletzte Grund.
 * Ein neues Konto ist `{ roles: [], assignments: [] }`. `next === undefined` heißt: nicht gesendet, nichts zu prüfen.
 * Das Konto vor der Änderung prüft der Hook zusätzlich mit `mayChangeAccount`.
 */
export function checkAssignmentChange(args: {
  actor: Account
  target: Account
  next: readonly Assignment[] | null | undefined
  matrix: RightMatrix
  areas: AreaMap
}): AssignmentRefusal | null {
  const { actor, target, next, matrix, areas } = args
  if (!actor || hasRole(actor, ROLE_ADMIN) || next === undefined) return null
  // Eine Zeile mit unlesbarer Rolle oder Bereichskennung (Liste, Zahl) würde sonst übersprungen und nie geprüft
  if (!isReadable(next)) return 'role-not-held'
  const changed = changedAreas(assignmentsByRole(target?.assignments), assignmentsByRole(next))
  if (changed.size === 0) return null

  if (!can(actor, 'groups.assign', matrix)) return 'no-right'
  if (actor.id !== undefined && target?.id !== undefined && String(actor.id) === String(target.id)) return 'own-account'

  const held = rolesOf(target)
  if ([...changed.keys()].some((role) => !held.includes(role))) return 'role-not-held'

  const moved = [...changed.values()].flat()
  // Ein Bereich, den die Karte nicht kennt, ergibt keine Gruppen: nie als harmlos lesen
  if (moved.some((id) => id !== AREA_ALL && !Object.hasOwn(areas, id))) return 'unknown-area'
  const own = scopeOf(actor, 'groups.assign', matrix, areas)
  if (own !== 'all') {
    // Ein leerer Bereich (z. B. nach dem Löschen seiner Gruppen) liegt nie „innerhalb“: Füllt der Admin ihn später, bekäme das Konto
    // Gruppen, die der Bereichsadmin nicht vergeben durfte
    const inside = (id: string) => id !== AREA_ALL && (areas[id]?.length ?? 0) > 0 && areas[id].every((group) => own.includes(Number(group)))
    if (!moved.every(inside)) return 'area-outside-scope'
  }

  // Nach der Änderung darf das Konto für den Akteur nicht tabu sein (Admin-Konto, mehr Rechte, größerer Bereich)
  if (!mayChangeAccount(actor, { ...target, assignments: [...(next ?? [])] }, matrix, areas)) return 'account-protected'
  return null
}
