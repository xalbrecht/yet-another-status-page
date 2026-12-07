import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignmentsByRole, checkAssignmentChange } from '@/lib/assignment-guard'
import type { RightMatrix } from '@/lib/rights'
import type { AreaMap, Assignment } from '@/lib/roles'

/**
 * Bereichsadmin (Issue #335): Prüfung einer Änderung der Zuweisungen. Gruppen: 1 = A, 2 = B.
 * Bereiche: a = {A}, b = {B}, ab = {A, B}. Der Akteur trägt ServiceDesk und Bereichsadmin, beide im Bereich a.
 */
const matrix: RightMatrix = { areaadmin: ['users.manage', 'groups.assign'], servicedesk: ['incidents.read', 'incidents.write'] }
const areas: AreaMap = { a: [1], b: [2], ab: [1, 2], leer: [] }

const row = (role: string, ...ids: string[]): Assignment => ({ role, areas: ids })
const actor = (id: number, assignments: Assignment[], roles = ['servicedesk', 'areaadmin']) => ({ id, roles, assignments })
const P = actor(1, [row('servicedesk', 'a'), row('areaadmin', 'a')])
const desk = (id: number, ...assignments: Assignment[]) => ({ id, roles: ['servicedesk'], assignments })
const check = (a: ReturnType<typeof actor>, target: object, next: Assignment[] | undefined) =>
  checkAssignmentChange({ actor: a, target: target as never, next, matrix, areas })

test('assignmentsByRole: vereinigt Zeilen je Rolle, liest Kennungen und Dokumente, lässt leere Rollen weg', () => {
  const map = assignmentsByRole([row('servicedesk', 'a'), { role: { id: 'servicedesk' }, areas: [{ id: 'b' }, 'a'] }, row('areaadmin'), { areas: ['a'] }])
  assert.deepEqual([...map.keys()], ['servicedesk'])
  assert.deepEqual([...(map.get('servicedesk') ?? [])].sort(), ['a', 'b'])
  assert.equal(assignmentsByRole(null).size, 0)
})

test('Admin darf alles, ein Aufruf ohne neue Zuweisungen oder ohne Änderung ist frei', () => {
  const admin = { id: 9, roles: ['admin'], assignments: [] }
  assert.equal(check(admin, desk(2), [row('servicedesk', 'ab')]), null)
  assert.equal(check(P, desk(2, row('servicedesk', 'a')), undefined), null)
  assert.equal(check(P, desk(2, row('servicedesk', 'a')), [row('servicedesk', 'a')]), null)
})

test('unveränderte Zuweisungen in anderer Form ergeben keinen Befund (das Formular sendet sie mit)', () => {
  const target = desk(2, row('servicedesk', 'a'))
  assert.equal(check(P, target, [{ id: 'zeile-9', role: { id: 'servicedesk' }, areas: [{ id: 'a' }] } as Assignment]), null)
  assert.equal(check(P, target, [row('servicedesk', 'a'), row('servicedesk', 'a')]), null)
  assert.equal(check(P, desk(2), [row('servicedesk')]), null)
  const noRight = actor(3, [row('servicedesk', 'a')], ['servicedesk'])
  assert.equal(check(noRight, target, [row('servicedesk', 'a')]), null)
})

test('ohne groups.assign wird nichts geändert', () => {
  const noRight = actor(3, [row('servicedesk', 'a')], ['servicedesk'])
  assert.equal(check(noRight, desk(2), [row('servicedesk', 'a')]), 'no-right')
})

test('das eigene Konto bleibt unverändert', () => {
  assert.equal(check(P, P, [row('servicedesk', 'a', 'b'), row('areaadmin', 'a')]), 'own-account')
})

test('nur Rollen, die das Konto schon hat, auch beim neuen Konto', () => {
  assert.equal(check(P, desk(2), [row('produktmanager', 'a')]), 'role-not-held')
  assert.equal(check(P, { roles: [], assignments: [] }, [row('servicedesk', 'a')]), 'role-not-held')
  assert.equal(check(P, { roles: [], assignments: [] }, []), null)
})

test('Bereiche vergibt er nur innerhalb des eigenen Bereichs', () => {
  const target = desk(2)
  assert.equal(check(P, target, [row('servicedesk', 'a')]), null)
  assert.equal(check(P, target, [row('servicedesk', 'b')]), 'area-outside-scope')
  assert.equal(check(P, target, [row('servicedesk', 'ab')]), 'area-outside-scope')
  assert.equal(check(P, target, [row('servicedesk', 'all')]), 'area-outside-scope')
  assert.equal(check(P, target, [row('servicedesk', 'a', 'b')]), 'area-outside-scope')
  assert.equal(check(P, target, [row('servicedesk', 'nope')]), 'unknown-area')
  // Ein leerer Bereich liegt nie im eigenen Bereich, auch nicht für einen Bereichsadmin mit Bereich a
  assert.equal(check(P, target, [row('servicedesk', 'leer')]), 'area-outside-scope')
})

test('mit dem Bereich „Gesamt“ darf er „Gesamt“ und jeden Bereich vergeben', () => {
  const wide = actor(4, [row('servicedesk', 'all'), row('areaadmin', 'all')])
  assert.equal(check(wide, desk(2), [row('servicedesk', 'all')]), null)
  assert.equal(check(wide, desk(2), [row('servicedesk', 'b')]), null)
  assert.equal(check(wide, desk(2), [row('servicedesk', 'leer')]), null)
  assert.equal(check(wide, desk(2), [row('servicedesk', 'nope')]), 'unknown-area')
})

test('Entfernen zählt wie Vergeben', () => {
  assert.equal(check(P, desk(2, row('servicedesk', 'a')), []), null)
  assert.equal(check(P, desk(2, row('servicedesk', 'a', 'b')), [row('servicedesk', 'a')]), 'area-outside-scope')
})

test('ist der eigene Bereich geschrumpft, bleibt ein früher vergebener Bereich außerhalb für ihn fest', () => {
  const shrunk = actor(5, [row('servicedesk', 'b'), row('areaadmin', 'b')])
  assert.equal(check(shrunk, desk(2, row('servicedesk', 'a')), []), 'area-outside-scope')
})

test('Konten mit Admin-Rolle oder mit mehr Rechten sind tabu', () => {
  assert.equal(check(P, { id: 3, roles: ['admin'], assignments: [] }, [row('admin', 'a')]), 'account-protected')
  const onlyAreaAdmin = actor(6, [row('areaadmin', 'a')], ['areaadmin'])
  assert.equal(check(onlyAreaAdmin, desk(2), [row('servicedesk', 'a')]), 'account-protected')
})

test('ein Bereich im Konto, den die Karte nicht kennt, wird nie als „keine Gruppen“ gelesen', () => {
  assert.equal(check(P, desk(2, row('servicedesk', 'geloescht')), [row('servicedesk', 'a')]), 'unknown-area')
})

test('Zeilen mit unlesbarer Rolle oder Bereichskennung werden abgelehnt, nie übersprungen', () => {
  const bad = (assignment: unknown) => check(P, desk(2), [assignment as Assignment])
  assert.equal(bad({ role: ['servicedesk'], areas: ['all'] }), 'role-not-held')
  assert.equal(bad({ role: '', areas: ['a'] }), 'role-not-held')
  assert.equal(bad({ areas: ['a'] }), 'role-not-held')
  assert.equal(bad({ role: 'servicedesk', areas: [['a']] }), 'role-not-held')
  assert.equal(bad({ role: 'servicedesk', areas: [7] }), 'role-not-held')
  // das eigene Konto mit zusätzlicher unlesbarer Zeile: ebenfalls abgelehnt
  assert.equal(check(P, P, [...(P.assignments as Assignment[]), { role: ['servicedesk'], areas: ['all'] } as unknown as Assignment]), 'role-not-held')
})
