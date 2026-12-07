import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import type { Field } from 'payload'
import { Users } from '@/collections/Users'
import { ta } from '@/lib/i18n/admin'
import { clearAreaCache } from '@/lib/areas-store'
import { clearMatrixCache } from '@/lib/rights-store'

/**
 * Bereichsadmin am Benutzer (Issue #335): Der Hook von `users` setzt `checkAssignmentChange` durch, das Feld `assignments` gehört
 * Trägern von `groups.assign`, die Auswahl der Bereiche zeigt nur den eigenen Bereich. Gruppen: 1 = A, 2 = B. Bereiche a = {A}, b = {B}.
 */
beforeEach(() => {
  clearAreaCache()
  clearMatrixCache()
})

type Hook = (args: Record<string, unknown>) => unknown
const change = Users.hooks?.beforeChange?.[0] as Hook

const req = (user: unknown) => ({
  user,
  payload: {
    findByID: async () => ({}),
    count: async () => ({ totalDocs: 1 }),
    find: async ({ collection }: { collection: string }) => ({
      docs:
        collection === 'areas'
          ? [{ id: 'a', groups: [1] }, { id: 'b', groups: [2] }, { id: 'all', groups: [] }]
          : [
              { id: 'areaadmin', rights: ['users.manage', 'groups.assign'] },
              { id: 'servicedesk', rights: ['incidents.read', 'incidents.write'] },
            ],
    }),
  },
})

const row = (role: string, ...areas: string[]) => ({ role, areas })
const P = { id: 1, roles: ['servicedesk', 'areaadmin'], assignments: [row('servicedesk', 'a'), row('areaadmin', 'a')] }
const T = { id: 2, roles: ['servicedesk'], assignments: [] }
const run = (user: unknown, data: Record<string, unknown>, originalDoc: unknown = T, operation = 'update') =>
  Promise.resolve(change({ data, originalDoc, operation, req: req(user) }))

const rejectsWith = (message: string) => (error: unknown) => {
  const e = error as { status?: number; message?: string }
  assert.equal(e.status, 409)
  assert.equal(e.message, message)
  return true
}

test('der Bereichsadmin vergibt einen Bereich seines Bereichs', async () => {
  await assert.doesNotReject(() => run(P, { assignments: [row('servicedesk', 'a')] }))
})

test('jeder Grund einer Ablehnung antwortet mit 409 und eigenem Text', async () => {
  const noRight = { id: 3, roles: ['servicedesk'], assignments: [row('servicedesk', 'a')] }
  await assert.rejects(() => run(noRight, { assignments: [row('servicedesk', 'a')] }), rejectsWith(ta('You may not assign service groups.')))
  await assert.rejects(() => run(P, { assignments: [row('servicedesk', 'a', 'b')] }, P), rejectsWith(ta('You cannot change your own service group assignments.')))
  await assert.rejects(() => run(P, { assignments: [row('produktmanager', 'a')] }), rejectsWith(ta('Assignments only for roles the account already has. An admin sets the roles.')))
  await assert.rejects(() => run(P, { assignments: [row('servicedesk', 'nope')] }), rejectsWith(ta('The area does not exist.')))
  await assert.rejects(() => run(P, { assignments: [row('servicedesk', 'b')] }), rejectsWith(ta('You can only assign or remove areas inside your own scope.')))
  // Bereich für groups.assign „Gesamt“, ServiceDesk nur a: Vergabe von b liegt im Bereich, das Konto wäre danach aber für ihn tabu
  const Q = { id: 6, roles: ['servicedesk', 'areaadmin'], assignments: [row('servicedesk', 'a'), row('areaadmin', 'all')] }
  await assert.rejects(() => run(Q, { assignments: [row('servicedesk', 'b')] }), rejectsWith(ta('You cannot change an account with more rights than your own.')))
})

test('Admin und interne Aufrufe ohne Benutzer sind frei', async () => {
  await assert.doesNotReject(() => run({ id: 9, roles: ['admin'] }, { assignments: [row('servicedesk', 'b')] }))
  await assert.doesNotReject(() => run(undefined, { assignments: [row('servicedesk', 'b')] }))
})

test('ein neues Konto bekommt vom Bereichsadmin keine Zuweisung, ohne Zuweisung wird es angelegt', async () => {
  await assert.rejects(() => run(P, { email: 'neu@example.invalid', assignments: [row('servicedesk', 'a')] }, undefined, 'create'), rejectsWith(ta('Assignments only for roles the account already has. An admin sets the roles.')))
  await assert.doesNotReject(() => run(P, { email: 'neu@example.invalid' }, undefined, 'create'))
  await assert.doesNotReject(() => run(P, { email: 'neu@example.invalid', assignments: [] }, undefined, 'create'))
})

test('nicht gesendete Zuweisungen werden nicht geprüft', async () => {
  await assert.doesNotReject(() => run(P, { name: 'Neuer Name' }))
})

const assignments = Users.fields.find((field) => 'name' in field && field.name === 'assignments') as Field & {
  access: Record<'create' | 'update', (args: { req: unknown }) => Promise<boolean> | boolean>
  fields: Array<Field & { filterOptions?: (args: { req: unknown }) => Promise<unknown> }>
}

test('das Feld assignments gehört Admin und Trägern von groups.assign, roles bleibt beim Admin', async () => {
  for (const op of ['create', 'update'] as const) {
    assert.equal(await assignments.access[op]({ req: req({ id: 9, roles: ['admin'] }) }), true)
    assert.equal(await assignments.access[op]({ req: req(P) }), true)
    assert.equal(await assignments.access[op]({ req: req({ id: 3, roles: ['servicedesk'] }) }), false)
    assert.equal(await assignments.access[op]({ req: req(undefined) }), false)
  }
  const roles = Users.fields.find((field) => 'name' in field && field.name === 'roles') as unknown as typeof assignments
  assert.equal(await roles.access.update({ req: req(P) }), false)
})

test('die Auswahl der Bereiche zeigt dem Bereichsadmin nur seinen Bereich', async () => {
  const options = assignments.fields.find((field) => 'name' in field && field.name === 'areas')?.filterOptions
  assert.ok(options)
  assert.equal(await options({ req: req({ id: 9, roles: ['admin'] }) }), true)
  assert.deepEqual(await options({ req: req(P) }), { id: { in: ['a'] } })
  const wide = { id: 5, roles: ['areaadmin'], assignments: [row('areaadmin', 'all')] }
  assert.equal(await options({ req: req(wide) }), true)
  assert.deepEqual(await options({ req: req({ id: 3, roles: ['servicedesk'] }) }), { id: { in: [] } })
})
