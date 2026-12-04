import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupScope, hasAnyRole, hasRole, rolesOf, scopeAllows, type AreaMap, type RoleUser } from '@/lib/roles'

// Bereiche (Issue #328): Zeilen der Sammlung `areas` ohne den festen Bereich „all“ (Gesamt)
const AREAS: AreaMap = { g1: [1], g2: [2], g12: [1, 2], g7: [7] }

const admin: RoleUser = { roles: ['admin'] }
const deskAll: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] }
const deskNone: RoleUser = { roles: ['servicedesk'] }
const deskGroups: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['g12'] }] }
const both: RoleUser = {
  roles: ['servicedesk', 'produktmanager'],
  assignments: [
    { role: 'servicedesk', areas: ['g1'] },
    { role: 'produktmanager', areas: [{ id: 'g2' }] },
  ],
}

test('hasRole und hasAnyRole prüfen die Rollenliste', () => {
  assert.equal(hasRole(admin, 'admin'), true)
  assert.equal(hasRole(admin, 'servicedesk'), false)
  assert.equal(hasAnyRole(both, ['admin', 'produktmanager']), true)
  assert.equal(hasAnyRole(deskNone, ['admin', 'produktmanager']), false)
})

test('Benutzer ohne Rollen haben nirgends Zugriff', () => {
  for (const user of [null, undefined, {}, { roles: [] }, { roles: null }] as RoleUser[]) {
    assert.equal(hasAnyRole(user, ['admin', 'servicedesk', 'produktmanager']), false)
    assert.deepEqual(groupScope(user, ['servicedesk', 'produktmanager'], AREAS), [])
    assert.equal(scopeAllows(user, ['servicedesk', 'produktmanager'], [1], 'any', AREAS), false)
  }
})

test('Admin hat den Bereich „alle“', () => {
  assert.equal(groupScope(admin, ['servicedesk'], AREAS), 'all')
  assert.equal(scopeAllows(admin, ['servicedesk'], [], 'all', AREAS), true)
})

test('ServiceDesk mit dem Bereich „Gesamt“ hat den Bereich „alle“', () => {
  assert.equal(groupScope(deskAll, ['servicedesk'], AREAS), 'all')
})

test('ServiceDesk ohne Bereich hat keine Gruppe', () => {
  assert.deepEqual(groupScope(deskNone, ['servicedesk'], AREAS), [])
})

test('Bereiche als Kennungen und als Dokumente ergeben dieselben Gruppen', () => {
  assert.deepEqual(groupScope(deskGroups, ['servicedesk'], AREAS), [1, 2])
  assert.deepEqual(groupScope({ roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: [{ id: 'g1' }, { id: 'g2' }] }] }, ['servicedesk'], AREAS), [1, 2])
})

test('Mit zwei Rollen gilt die Menge der jeweils gefragten Rolle', () => {
  assert.deepEqual(groupScope(both, ['servicedesk'], AREAS), [1])
  assert.deepEqual(groupScope(both, ['produktmanager'], AREAS), [2])
  assert.deepEqual(groupScope(both, ['servicedesk', 'produktmanager'], AREAS), [1, 2])
})

test('Gruppen einer Rolle zählen nicht, wenn der Benutzer die Rolle nicht hat', () => {
  const user: RoleUser = {
    roles: ['servicedesk'],
    assignments: [
      { role: 'servicedesk', areas: ['g1'] },
      { role: 'produktmanager', areas: ['all'] },
    ],
  }
  assert.deepEqual(groupScope(user, ['produktmanager'], AREAS), [])
})

test('scopeAllows: „any“ verlangt eine, „all“ jede Gruppe im Bereich', () => {
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [1, 3], 'any', AREAS), true)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [1, 3], 'all', AREAS), false)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [1, 2], 'all', AREAS), true)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [3], 'any', AREAS), false)
})

test('scopeAllows: ohne Gruppen am Objekt darf mit Gruppenliste nur Admin, der Bereich „alle“ darf auch', () => {
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [], 'any', AREAS), false)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [], 'all', AREAS), false)
  assert.equal(scopeAllows(deskAll, ['servicedesk'], [], 'all', AREAS), true)
  assert.equal(scopeAllows(admin, ['servicedesk'], [], 'all', AREAS), true)
  assert.equal(scopeAllows(deskNone, ['servicedesk'], [], 'all', AREAS), false)
})

test('scopeAllows: Bereich „Gesamt“ erlaubt jede Gruppe', () => {
  assert.equal(scopeAllows(deskAll, ['servicedesk'], [7, 8], 'all', AREAS), true)
})

test('rolesOf liest Kennungen und geladene Rollen gleich', () => {
  assert.deepEqual(rolesOf({ roles: ['servicedesk', { id: 'produktmanager' }] }), ['servicedesk', 'produktmanager'])
  assert.deepEqual(rolesOf({ roles: [] }), [])
  assert.deepEqual(rolesOf({ roles: null }), [])
  assert.deepEqual(rolesOf(null), [])
})

test('Admin als geladenes Dokument zählt als Admin', () => {
  assert.equal(hasRole({ roles: [{ id: 'admin' }] }, 'admin'), true)
  assert.equal(groupScope({ roles: [{ id: 'admin' }] }, ['servicedesk'], AREAS), 'all')
})

test('Eine eigene Rolle hat ihren Bereich aus der Zuweisung', () => {
  const user: RoleUser = { roles: ['schicht'], assignments: [{ role: { id: 'schicht' }, areas: ['g7'] }] }
  assert.deepEqual(groupScope(user, ['schicht'], AREAS), [7])
  assert.deepEqual(groupScope(user, ['servicedesk'], AREAS), [])
})

test('Eine Rolle ohne Zuweisung hat keinen Bereich', () => {
  assert.deepEqual(groupScope({ roles: ['schicht'] }, ['schicht'], AREAS), [])
})

test('Zwei Zuweisungen derselben Rolle ergeben die Vereinigung, „Gesamt“ gewinnt', () => {
  const two: RoleUser = {
    roles: ['servicedesk'],
    assignments: [
      { role: 'servicedesk', areas: ['g1'] },
      { role: 'servicedesk', areas: ['g2'] },
    ],
  }
  assert.deepEqual(groupScope(two, ['servicedesk'], AREAS), [1, 2])
  const all: RoleUser = {
    roles: ['servicedesk'],
    assignments: [
      { role: 'servicedesk', areas: ['g1'] },
      { role: 'servicedesk', areas: ['all'] },
    ],
  }
  assert.equal(groupScope(all, ['servicedesk'], AREAS), 'all')
})

test('„Gesamt“ ergibt „alle“, auch wenn die AreaMap leer ist', () => {
  assert.equal(groupScope(deskAll, ['servicedesk'], {}), 'all')
  assert.equal(groupScope(deskAll, ['servicedesk']), 'all')
})

test('Mehrere Bereiche vereinigen sich ohne Doppelte', () => {
  const user: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['g12', 'g1', 'g7'] }] }
  assert.deepEqual([...(groupScope(user, ['servicedesk'], AREAS) as number[])].sort(), [1, 2, 7])
})

test('Ein Bereich ohne Zeile in der AreaMap ergibt keine Gruppen und keinen Fehler', () => {
  for (const id of ['gibt-es-nicht', 'constructor', '__proto__', 'toString']) {
    const user: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: [id] }] }
    assert.deepEqual(groupScope(user, ['servicedesk'], AREAS), [], id)
  }
})

test('Eine Gruppe in keinem Bereich bleibt für Nicht-Admins unsichtbar', () => {
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [9], 'any', AREAS), false)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [9], 'all', AREAS), false)
  assert.equal(scopeAllows(deskAll, ['servicedesk'], [9], 'any', AREAS), true)
  assert.equal(scopeAllows(admin, ['servicedesk'], [9], 'any', AREAS), true)
})
