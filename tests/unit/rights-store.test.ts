import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import type { Payload } from 'payload'
import { DEFAULT_MATRIX, RIGHTS, can } from '@/lib/rights'
import { builtInName, clearMatrixCache, ensureBuiltInRoles, getMatrix, matrixFor, matrixFromRoles } from '@/lib/rights-store'

beforeEach(() => clearMatrixCache())

/** Gefälschte Payload-Instanz: `find` liefert die Rollen, `create` merkt sie sich. */
function fakePayload(initial: { id: string; rights?: string[] }[]) {
  const roles: { id: string; name?: string; rights?: string[] }[] = [...initial]
  const calls = { find: 0, create: [] as string[] }
  const payload = {
    find: async () => {
      calls.find += 1
      return { docs: [...roles] }
    },
    create: async ({ data }: { data: { id: string; name?: string; rights: string[] } }) => {
      calls.create.push(data.id)
      roles.push(data)
      return data
    },
    findByID: async ({ id }: { id: string }) => roles.find((role) => role.id === id) ?? null,
  } as unknown as Payload
  return { payload, calls, roles }
}

test('matrixFromRoles: Admin hat immer alle Rechte, auch bei leerer Liste in der Datenbank', () => {
  const matrix = matrixFromRoles([{ id: 'admin', rights: [] }, { id: 'servicedesk', rights: ['incidents.read'] }])
  assert.deepEqual(matrix.admin, RIGHTS)
  assert.deepEqual(matrix.servicedesk, ['incidents.read'])
})

test('matrixFromRoles: ohne Rollen gilt die Vorgabe', () => {
  assert.equal(matrixFromRoles([]), DEFAULT_MATRIX)
})

test('matrixFromRoles: eine Rolle ohne Rechtefeld hat keine Rechte, eine eigene Rolle zählt', () => {
  const matrix = matrixFromRoles([{ id: 'admin' }, { id: 'schicht', rights: ['incidents.read', 'media.manage'] }, { id: 'leer', rights: null }])
  assert.deepEqual(matrix.leer, [])
  assert.equal(can({ roles: ['schicht'] }, 'media.manage', matrix), true)
  assert.equal(can({ roles: ['schicht'] }, 'users.manage', matrix), false)
})

test('matrixFromRoles: eine Rolle namens __proto__ ändert die Matrix nicht', () => {
  const matrix = matrixFromRoles([{ id: 'admin' }, { id: '__proto__', rights: ['users.manage'] }])
  assert.equal(can({ roles: ['x'] }, 'users.manage', matrix), false)
  assert.equal(Object.getPrototypeOf(matrix), Object.prototype)
})

test('getMatrix: liest die Rollen einmal und hält sie kurz im Speicher', async () => {
  const { payload, calls } = fakePayload([{ id: 'servicedesk', rights: ['templates.manage'] }])
  const first = await getMatrix(payload)
  const second = await getMatrix(payload)
  assert.equal(calls.find, 1)
  assert.equal(first, second)
  assert.deepEqual(first.servicedesk, ['templates.manage'])
})

test('clearMatrixCache: eine Änderung wirkt sofort', async () => {
  const { payload, roles } = fakePayload([{ id: 'servicedesk', rights: ['templates.manage'] }])
  assert.deepEqual((await getMatrix(payload)).servicedesk, ['templates.manage'])
  roles[0] = { id: 'servicedesk', rights: ['media.manage'] }
  clearMatrixCache()
  assert.deepEqual((await getMatrix(payload)).servicedesk, ['media.manage'])
})

test('getMatrix: ein Datenbankfehler wird nicht verschluckt und nicht gespeichert', async () => {
  let fail = true
  const payload = {
    find: async () => {
      if (fail) throw new Error('db down')
      return { docs: [{ id: 'servicedesk', rights: ['media.manage'] }] }
    },
  } as unknown as Payload
  await assert.rejects(() => getMatrix(payload), /db down/)
  fail = false
  assert.deepEqual((await getMatrix(payload)).servicedesk, ['media.manage'])
})

test('matrixFor: eine übergebene Matrix hat Vorrang, ohne Payload gilt die Vorgabe', async () => {
  const own = { servicedesk: ['media.manage'] }
  assert.equal(await matrixFor({}, own), own)
  assert.equal(await matrixFor(undefined), DEFAULT_MATRIX)
  const { payload } = fakePayload([{ id: 'servicedesk', rights: ['incidents.read'] }])
  assert.deepEqual((await matrixFor({ payload })).servicedesk, ['incidents.read'])
})

test('ensureBuiltInRoles: legt fehlende Grundrollen mit der Vorgabe an und lässt vorhandene unverändert', async () => {
  const { payload, calls, roles } = fakePayload([{ id: 'servicedesk', rights: ['media.manage'] }])
  await ensureBuiltInRoles(payload)
  assert.deepEqual(calls.create.sort(), ['admin', 'produktmanager'])
  assert.deepEqual(roles.find((role) => role.id === 'servicedesk')?.rights, ['media.manage'])
  assert.deepEqual(roles.find((role) => role.id === 'produktmanager')?.rights, [...(DEFAULT_MATRIX.produktmanager ?? [])])
  calls.create.length = 0
  await ensureBuiltInRoles(payload)
  assert.deepEqual(calls.create, [])
})

// Issue #337: Die Anzeigenamen der Grundrollen folgen DEFAULT_LANGUAGE (die Unit-Tests laufen auf Deutsch), die Kennungen bleiben.
test('builtInName: Grundrollen heißen in der Sprache des Servers, Admin bleibt Admin', () => {
  assert.equal(builtInName('admin'), 'Admin')
  assert.equal(builtInName('servicedesk'), 'ServiceDesk')
  assert.equal(builtInName('produktmanager'), 'Produktmanager')
})

test('ensureBuiltInRoles: neue Grundrollen tragen den Namen der Serversprache', async () => {
  const { payload, roles } = fakePayload([])
  await ensureBuiltInRoles(payload)
  assert.deepEqual(roles.map((role) => [role.id, role.name]).sort(), [['admin', 'Admin'], ['produktmanager', 'Produktmanager'], ['servicedesk', 'ServiceDesk']])
})
