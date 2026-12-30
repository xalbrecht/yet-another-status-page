import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RIGHTS, can, mayChangeAccount, missingRequiredRights, scopeAllowsRight, scopeOf, type Right } from '@/lib/rights'
import { reportScopeOf } from '@/lib/report/scope'
import { RIGHT_INFO, rightDescription, rightLabel } from '@/lib/rights-text'
import type { AreaMap, RoleUser } from '@/lib/roles'

// Bereiche (Issue #328): Zeilen der Sammlung `areas` ohne „all“
const AREAS: AreaMap = { g1: [1], g2: [2], g12: [1, 2], g5: [5], g3: [3] }

// Rechtekatalog (Issue #314, Stufe 1): Vorgabewerte entsprechen der Tabelle „What each role can do“ in docs/src/admin/roles.md.
// Die Tabelle steht hier von Hand, nicht aus DEFAULT_MATRIX abgeleitet.
const TABLE: Record<Right, { admin: boolean; servicedesk: boolean; produktmanager: boolean }> = {
  'incidents.read': { admin: true, servicedesk: true, produktmanager: true },
  'incidents.write': { admin: true, servicedesk: true, produktmanager: false },
  'maintenances.read': { admin: true, servicedesk: true, produktmanager: true },
  'maintenances.write': { admin: true, servicedesk: true, produktmanager: true },
  'templates.manage': { admin: true, servicedesk: true, produktmanager: false },
  'notifications.manage': { admin: true, servicedesk: true, produktmanager: false },
  'report.view': { admin: true, servicedesk: false, produktmanager: true },
  'report.send': { admin: true, servicedesk: false, produktmanager: true },
  'statuslog.read': { admin: true, servicedesk: false, produktmanager: true },
  'services.read': { admin: true, servicedesk: true, produktmanager: true },
  'services.write': { admin: true, servicedesk: false, produktmanager: false },
  'services.shortcode.write': { admin: true, servicedesk: false, produktmanager: true },
  'subscribers.manage': { admin: true, servicedesk: false, produktmanager: false },
  'subscriber-groups.manage': { admin: true, servicedesk: true, produktmanager: false },
  'users.manage': { admin: true, servicedesk: false, produktmanager: false },
  'media.manage': { admin: true, servicedesk: true, produktmanager: false },
  'settings.manage': { admin: true, servicedesk: false, produktmanager: false },
  'report-settings.manage': { admin: true, servicedesk: false, produktmanager: false },
  'ticker.manage': { admin: true, servicedesk: false, produktmanager: false },
  'system.info': { admin: true, servicedesk: false, produktmanager: false },
  'statuslog.rebuild': { admin: true, servicedesk: false, produktmanager: false },
  'groups.assign': { admin: true, servicedesk: false, produktmanager: false },
}

const admin: RoleUser = { roles: ['admin'] }
const deskAll: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] }
const deskGroups: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['g12'] }] }
const pmGroups: RoleUser = { roles: ['produktmanager'], assignments: [{ role: 'produktmanager', areas: [{ id: 'g2' }] }] }
const both: RoleUser = { roles: ['servicedesk', 'produktmanager'], assignments: [{ role: 'servicedesk', areas: ['g1'] }, { role: 'produktmanager', areas: ['g2'] }] }

test('mayChangeAccount: ein Konto mit Admin-Rolle ändert nur ein Admin oder das Konto selbst, auch bei allen 22 Rechten', () => {
  const matrix = { alles: [...RIGHTS] }
  const all: NonNullable<RoleUser> & { id: number } = { id: 1, roles: ['alles'], assignments: [{ role: 'alles', areas: ['all'] }] }
  const admin2: NonNullable<RoleUser> & { id: number } = { id: 2, roles: ['admin'] }
  assert.equal(mayChangeAccount(all, admin2, matrix, AREAS), false)
  assert.equal(mayChangeAccount(admin2, all, matrix, AREAS), true)
  assert.equal(mayChangeAccount({ id: 2, roles: ['admin'] }, admin2, matrix, AREAS), true)
})

test('mayChangeAccount: auch der Gruppenbereich des Kontos darf den eigenen nicht übersteigen', () => {
  const matrix = { servicedesk: ['incidents.read', 'incidents.write'] }
  const desk = (areas: string[], id = 2): NonNullable<RoleUser> & { id: number } => ({ id, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas }] })
  const actor = desk(['g1'], 1)
  assert.equal(mayChangeAccount(actor, desk(['g1']), matrix, AREAS), true)
  assert.equal(mayChangeAccount(actor, desk([]), matrix, AREAS), true)
  assert.equal(mayChangeAccount(actor, desk(['g12']), matrix, AREAS), false)
  assert.equal(mayChangeAccount(actor, desk(['all']), matrix, AREAS), false)
  assert.equal(mayChangeAccount(desk(['all'], 1), desk(['g5']), matrix, AREAS), true)
  assert.equal(mayChangeAccount(desk(['all'], 1), desk(['all']), matrix, AREAS), true)
  // Der Vergleich läuft über die aufgelösten Gruppen, nicht über die Kennung des Bereichs
  assert.equal(mayChangeAccount(desk(['g12'], 1), desk(['g1']), matrix, AREAS), true)
  assert.equal(mayChangeAccount(desk(['g12'], 1), desk(['g3']), matrix, AREAS), false)
  // Ein Bereich, den die Karte nicht kennt (gelöscht oder Karte nicht geladen), lässt Nicht-Admins das Konto nie ändern
  assert.equal(mayChangeAccount(actor, desk(['gibt-es-nicht']), matrix, AREAS), false)
  assert.equal(mayChangeAccount(actor, desk(['g1']), matrix, {}), false)
  assert.equal(mayChangeAccount(desk(['gibt-es-nicht'], 1), desk(['g1']), matrix, AREAS), false)
  // Admin und das Konto selbst bleiben frei
  assert.equal(mayChangeAccount({ id: 1, roles: ['admin'] }, desk(['gibt-es-nicht']), matrix, {}), true)
  assert.equal(mayChangeAccount(desk(['gibt-es-nicht'], 2), desk(['gibt-es-nicht'], 2), matrix, {}), true)
  // „Gesamt“ braucht keine Zeile in der Karte
  assert.equal(mayChangeAccount(desk(['all'], 1), desk(['all']), matrix, {}), true)
})

test('Katalog: 22 Rechte ohne Doppelte', () => {
  assert.equal(RIGHTS.length, 22)
  assert.equal(new Set(RIGHTS).size, 22)
  assert.deepEqual([...RIGHTS].sort(), Object.keys(TABLE).sort())
})

test('Vorgabematrix entspricht der Tabelle für jede Rolle und jedes Recht', () => {
  for (const right of RIGHTS) {
    for (const role of ['admin', 'servicedesk', 'produktmanager'] as const) {
      assert.equal(can({ roles: [role] }, right), TABLE[right][role], `${role} / ${right}`)
    }
  }
})

test('Admin hat alle Rechte, auch bei leerer Matrix', () => {
  for (const right of RIGHTS) assert.equal(can(admin, right, {}), true, right)
})

test('ohne Rolle oder mit unbekannter Rolle kein Recht und kein Fehler', () => {
  const users = [null, undefined, {}, { roles: [] }, { roles: null }, { roles: ['gibt-es-nicht'] }] as RoleUser[]
  for (const user of users) {
    for (const right of RIGHTS) assert.equal(can(user, right), false, right)
  }
})

test('zwei Rollen addieren die Rechte', () => {
  assert.equal(can(both, 'report.view'), true)
  assert.equal(can(both, 'templates.manage'), true)
  assert.equal(can(both, 'services.write'), false)
})

test('Matrix mit unbekannter Kennung oder fehlender Rolle bricht nichts', () => {
  assert.equal(can(deskGroups, 'incidents.read', { servicedesk: ['gibt-es-nicht'] }), false)
  assert.equal(can(pmGroups, 'report.view', { servicedesk: [] }), false)
  assert.equal(can(deskGroups, 'incidents.read', { servicedesk: ['incidents.read'] }), true)
})

test('scopeOf: Admin und der Bereich „Gesamt“ ergeben „alle“', () => {
  assert.equal(scopeOf(admin, 'incidents.write'), 'all')
  assert.equal(scopeOf(deskAll, 'incidents.write'), 'all')
})

test('scopeOf: nur die Rollen zählen, die das Recht tragen', () => {
  assert.deepEqual(scopeOf(deskGroups, 'incidents.write', undefined, AREAS), [1, 2])
  assert.deepEqual(scopeOf(both, 'incidents.write', undefined, AREAS), [1])
  assert.deepEqual([...(scopeOf(both, 'maintenances.write', undefined, AREAS) as number[])].sort(), [1, 2])
  assert.deepEqual(scopeOf(both, 'report.view', undefined, AREAS), [2])
  assert.deepEqual(scopeOf(pmGroups, 'incidents.write', undefined, AREAS), [])
})

test('scopeOf: Recht ohne Bereich liefert keinen Bereich, can bleibt wahr', () => {
  assert.deepEqual(scopeOf(deskGroups, 'templates.manage'), [])
  assert.equal(can(deskGroups, 'templates.manage'), true)
})

test('scopeAllowsRight: „any“ verlangt eine, „all“ jede Gruppe im Bereich', () => {
  const desk: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['g1'] }] }
  assert.equal(scopeAllowsRight(desk, 'incidents.write', [1], 'all', undefined, AREAS), true)
  assert.equal(scopeAllowsRight(desk, 'incidents.write', [1, 2], 'all', undefined, AREAS), false)
  assert.equal(scopeAllowsRight(desk, 'incidents.write', [1, 2], 'any', undefined, AREAS), true)
  assert.equal(scopeAllowsRight(admin, 'incidents.write', [], 'all'), true)
  assert.equal(scopeAllowsRight(pmGroups, 'incidents.write', [2], 'any', undefined, AREAS), false)
})

test('jedes Recht hat einen deutschen Namen und eine deutsche Beschreibung', () => {
  for (const right of RIGHTS) {
    assert.ok(rightLabel(right).trim() !== '', `${right}: Name leer`)
    assert.ok(rightDescription(right).trim() !== '', `${right}: Beschreibung leer`)
    assert.notEqual(rightLabel(right), RIGHT_INFO[right].label, `${right}: Name nicht übersetzt`)
    assert.notEqual(rightDescription(right), RIGHT_INFO[right].description, `${right}: Beschreibung nicht übersetzt`)
  }
})

test('reportScopeOf: Admin „alle“, Produktmanager sein Bereich, anonym im Testmodus „alle“, ServiceDesk keiner', () => {
  assert.equal(reportScopeOf(admin), 'all')
  assert.deepEqual(reportScopeOf(pmGroups, undefined, AREAS), [2])
  assert.equal(reportScopeOf(null), 'all')
  assert.deepEqual(reportScopeOf(deskGroups, undefined, AREAS), [])
})

test('Rollennamen wie Eigenschaften von Object.prototype lösen keinen Fehler aus und geben kein Recht', () => {
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const user = { roles: [name] } as unknown as RoleUser
    for (const right of RIGHTS) assert.equal(can(user, right), false, `${name} / ${right}`)
  }
})

test('Matrixeintrag, der keine Liste ist, zählt nicht (kein Teilstring-Treffer)', () => {
  const matrix = { servicedesk: 'xx incidents.read yy' } as unknown as Parameters<typeof can>[2]
  assert.equal(can(deskGroups, 'incidents.read', matrix), false)
})

test('missingRequiredRights: groups.assign verlangt users.manage', () => {
  assert.deepEqual(missingRequiredRights(['groups.assign']), ['users.manage'])
  assert.deepEqual(missingRequiredRights(['groups.assign', 'users.manage']), [])
  assert.deepEqual(missingRequiredRights(['incidents.read']), [])
  assert.deepEqual(missingRequiredRights(['unbekannt', 'groups.assign', 'groups.assign']), ['users.manage'])
})
