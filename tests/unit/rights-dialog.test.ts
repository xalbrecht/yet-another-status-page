import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RIGHTS } from '@/lib/rights'
import { RIGHT_GROUPS, diffRoles, slugifyRoleId, validateNewRole, withRequiredRights } from '@/lib/rights-dialog'

// Dialog „Rollen und Rechte“ (Issue #326): reine Logik ohne Oberfläche.

test('jedes Recht des Katalogs steht genau einmal in einer Gruppe des Dialogs', () => {
  const listed = RIGHT_GROUPS.flatMap((group) => group.rights)
  assert.deepEqual([...listed].sort(), [...RIGHTS].sort())
  assert.equal(new Set(listed).size, listed.length)
})

test('slugifyRoleId bildet Namen auf gültige Kennungen ab', () => {
  assert.equal(slugifyRoleId('Dienstgruppen-Admin'), 'dienstgruppen-admin')
  assert.equal(slugifyRoleId('  Größe Ärzte  '), 'groesse-aerzte')
  assert.equal(slugifyRoleId('A / B'), 'a-b')
  assert.equal(slugifyRoleId('!!!'), '')
  assert.equal(slugifyRoleId('x'.repeat(60)).length, 40)
})

test('validateNewRole prüft Name und Kennung', () => {
  const existing = ['admin', 'servicedesk']
  assert.deepEqual(validateNewRole('Beobachter', existing), { ok: true, id: 'beobachter' })
  assert.deepEqual(validateNewRole('   ', existing), { ok: false, error: 'empty' })
  assert.deepEqual(validateNewRole('???', existing), { ok: false, error: 'empty' })
  assert.deepEqual(validateNewRole('ServiceDesk', existing), { ok: false, error: 'taken', id: 'servicedesk' })
})

test('diffRoles meldet nur geänderte Rollen, Admin nie', () => {
  const base = [
    { id: 'admin', name: 'Admin', rights: [] as string[] },
    { id: 'a', name: 'A', rights: ['incidents.read'] },
    { id: 'b', name: 'B', rights: ['incidents.read', 'report.view'] },
  ]
  const draft = [
    { id: 'admin', name: 'Chef', rights: ['users.manage'] },
    { id: 'a', name: 'A', rights: ['incidents.read'] },
    { id: 'b', name: 'B2', rights: ['report.view', 'incidents.write'] },
  ]
  assert.deepEqual(diffRoles(base, draft), {
    changes: [{ id: 'b', name: 'B2', rights: ['report.view', 'incidents.write'] }],
    rightCount: 2,
  })
  // Reihenfolge der Rechte allein ist keine Änderung
  assert.deepEqual(diffRoles(base, [base[0], base[1], { id: 'b', name: 'B', rights: ['report.view', 'incidents.read'] }]).changes, [])
})

test('diffRoles: reiner Namenswechsel zählt keine Rechte, unbekannte Rollen werden übergangen', () => {
  const base = [{ id: 'a', name: 'A', rights: ['incidents.read'] }]
  assert.deepEqual(diffRoles(base, [{ id: 'a', name: 'A2', rights: ['incidents.read'] }]), {
    changes: [{ id: 'a', name: 'A2', rights: ['incidents.read'] }],
    rightCount: 0,
  })
  // Rolle nur im Entwurf (neu angelegt) oder nur in der Basis (gelöscht): keine Änderung
  assert.deepEqual(diffRoles(base, [{ id: 'neu', name: 'Neu', rights: ['report.view'] }]), { changes: [], rightCount: 0 })
})

test('withRequiredRights: Einschalten nimmt Pflichtrechte mit, Ausschalten nimmt abhängige Rechte mit', () => {
  assert.deepEqual([...withRequiredRights([], 'groups.assign', true)].sort(), ['groups.assign', 'users.manage'])
  assert.deepEqual(withRequiredRights(['users.manage', 'groups.assign'], 'users.manage', false), [])
  assert.deepEqual([...withRequiredRights(['incidents.read'], 'incidents.write', true)].sort(), ['incidents.read', 'incidents.write'])
  assert.deepEqual(withRequiredRights(['users.manage', 'groups.assign'], 'groups.assign', false), ['users.manage'])
})
