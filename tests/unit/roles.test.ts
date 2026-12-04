import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupScope, hasAnyRole, hasRole, rolesOf, scopeAllows, type RoleUser } from '@/lib/roles'

const admin: RoleUser = { roles: ['admin'] }
const deskAll: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', allGroups: true }] }
const deskNone: RoleUser = { roles: ['servicedesk'] }
const deskGroups: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', groups: [1, 2] }] }
const both: RoleUser = {
  roles: ['servicedesk', 'produktmanager'],
  assignments: [
    { role: 'servicedesk', groups: [1] },
    { role: 'produktmanager', groups: [{ id: 2 }] },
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
    assert.deepEqual(groupScope(user, ['servicedesk', 'produktmanager']), [])
    assert.equal(scopeAllows(user, ['servicedesk', 'produktmanager'], [1], 'any'), false)
  }
})

test('Admin hat den Bereich „alle“', () => {
  assert.equal(groupScope(admin, ['servicedesk']), 'all')
  assert.equal(scopeAllows(admin, ['servicedesk'], [], 'all'), true)
})

test('ServiceDesk mit Haken „alle Gruppen“ hat den Bereich „alle“', () => {
  assert.equal(groupScope(deskAll, ['servicedesk']), 'all')
})

test('ServiceDesk ohne Haken und ohne Gruppe hat keine Gruppe', () => {
  assert.deepEqual(groupScope(deskNone, ['servicedesk']), [])
})

test('Gruppen als Zahlen und als Objekte ergeben denselben Bereich', () => {
  assert.deepEqual(groupScope(deskGroups, ['servicedesk']), [1, 2])
  assert.deepEqual(groupScope({ roles: ['servicedesk'], assignments: [{ role: 'servicedesk', groups: [{ id: 1 }, { id: 2 }] }] }, ['servicedesk']), [1, 2])
})

test('Mit zwei Rollen gilt die Menge der jeweils gefragten Rolle', () => {
  assert.deepEqual(groupScope(both, ['servicedesk']), [1])
  assert.deepEqual(groupScope(both, ['produktmanager']), [2])
  assert.deepEqual(groupScope(both, ['servicedesk', 'produktmanager']), [1, 2])
})

test('Gruppen einer Rolle zählen nicht, wenn der Benutzer die Rolle nicht hat', () => {
  const user: RoleUser = {
    roles: ['servicedesk'],
    assignments: [
      { role: 'servicedesk', groups: [1] },
      { role: 'produktmanager', allGroups: true, groups: [2] },
    ],
  }
  assert.deepEqual(groupScope(user, ['produktmanager']), [])
})

test('scopeAllows: „any“ verlangt eine, „all“ jede Gruppe im Bereich', () => {
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [1, 3], 'any'), true)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [1, 3], 'all'), false)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [1, 2], 'all'), true)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [3], 'any'), false)
})

test('scopeAllows: ohne Gruppen am Objekt darf mit Gruppenliste nur Admin, der Bereich „alle“ darf auch', () => {
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [], 'any'), false)
  assert.equal(scopeAllows(deskGroups, ['servicedesk'], [], 'all'), false)
  assert.equal(scopeAllows(deskAll, ['servicedesk'], [], 'all'), true)
  assert.equal(scopeAllows(admin, ['servicedesk'], [], 'all'), true)
  assert.equal(scopeAllows(deskNone, ['servicedesk'], [], 'all'), false)
})

test('scopeAllows: Bereich „alle“ erlaubt jede Gruppe', () => {
  assert.equal(scopeAllows(deskAll, ['servicedesk'], [7, 8], 'all'), true)
})

test('rolesOf liest Kennungen und geladene Rollen gleich', () => {
  assert.deepEqual(rolesOf({ roles: ['servicedesk', { id: 'produktmanager' }] }), ['servicedesk', 'produktmanager'])
  assert.deepEqual(rolesOf({ roles: [] }), [])
  assert.deepEqual(rolesOf({ roles: null }), [])
  assert.deepEqual(rolesOf(null), [])
})

test('Admin als geladenes Dokument zählt als Admin', () => {
  assert.equal(hasRole({ roles: [{ id: 'admin' }] }, 'admin'), true)
  assert.equal(groupScope({ roles: [{ id: 'admin' }] }, ['servicedesk']), 'all')
})

test('Eine eigene Rolle hat ihren Bereich aus der Zuweisung', () => {
  const user: RoleUser = { roles: ['schicht'], assignments: [{ role: { id: 'schicht' }, groups: [7] }] }
  assert.deepEqual(groupScope(user, ['schicht']), [7])
  assert.deepEqual(groupScope(user, ['servicedesk']), [])
})

test('Eine Rolle ohne Zuweisung hat keinen Bereich', () => {
  assert.deepEqual(groupScope({ roles: ['schicht'] }, ['schicht']), [])
})

test('Zwei Zuweisungen derselben Rolle ergeben die Vereinigung, der Haken gewinnt', () => {
  const two: RoleUser = {
    roles: ['servicedesk'],
    assignments: [
      { role: 'servicedesk', groups: [1] },
      { role: 'servicedesk', groups: [2] },
    ],
  }
  assert.deepEqual(groupScope(two, ['servicedesk']), [1, 2])
  const all: RoleUser = {
    roles: ['servicedesk'],
    assignments: [
      { role: 'servicedesk', groups: [1] },
      { role: 'servicedesk', allGroups: true },
    ],
  }
  assert.equal(groupScope(all, ['servicedesk']), 'all')
})
