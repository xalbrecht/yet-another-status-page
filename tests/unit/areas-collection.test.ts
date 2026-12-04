import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import type { Field, Payload } from 'payload'
import { Areas } from '@/collections/Areas'
import { Users } from '@/collections/Users'
import { ServiceGroups } from '@/collections/ServiceGroups'
import { clearAreaCache, getAreaMap } from '@/lib/areas-store'

beforeEach(() => clearAreaCache())

type Hook = (args: Record<string, unknown>) => unknown
const hook = (name: 'beforeChange' | 'beforeDelete' | 'afterChange' | 'afterDelete') => Areas.hooks?.[name]?.[0] as Hook
// `users` Benutzer tragen den Bereich `nord`, `stale` Benutzer haben nur einen liegen gebliebenen Verweis (ohne gespeicherte Zuweisung)
const areasReq = (users: number, stale = 0) => ({
  payload: {
    find: async () => ({
      docs: [
        ...Array.from({ length: users }, () => ({ assignments: [{ role: 'servicedesk', areas: ['nord'] }] })),
        ...Array.from({ length: stale }, () => ({ assignments: [] })),
      ],
    }),
  },
})

const fieldOf = (name: string): Field & { validate?: (value: unknown, options: unknown) => unknown } =>
  Areas.fields.find((field) => 'name' in field && field.name === name) as never

test('Bereiche ändert nur der Admin, jede Rolle des Admin-Bereichs liest sie, anonym nichts', async () => {
  const ask = (op: 'read' | 'create' | 'update' | 'delete', user: unknown) => (Areas.access?.[op] as Hook)({ req: { user } })
  for (const op of ['create', 'update', 'delete'] as const) {
    assert.equal(await ask(op, { id: 1, roles: ['admin'] }), true, op)
    assert.equal(await ask(op, { id: 1, roles: ['servicedesk'] }), false, op)
    assert.equal(await ask(op, null), false, op)
  }
  assert.equal(await ask('read', { id: 1, roles: ['servicedesk'] }), true)
  assert.equal(await ask('read', { id: 1, roles: [{ id: 'produktmanager' }] }), true)
  assert.equal(await ask('read', { id: 1, roles: [] }), false)
  assert.equal(await ask('read', null), false)
})

test('„Gesamt“ lässt sich nicht ändern, „all“ legt nur das System an', () => {
  const change = hook('beforeChange')
  assert.throws(() => change({ data: {}, originalDoc: { id: 'all' }, operation: 'update', req: { user: { roles: ['admin'] } } }))
  assert.doesNotThrow(() => change({ data: {}, originalDoc: { id: 'nord' }, operation: 'update', req: { user: { roles: ['admin'] } } }))
  assert.throws(() => change({ data: { id: 'all' }, operation: 'create', req: { user: { roles: ['admin'] } } }))
  assert.doesNotThrow(() => change({ data: { id: 'all' }, operation: 'create', req: {} }))
  assert.doesNotThrow(() => change({ data: { id: 'nord' }, operation: 'create', req: { user: { roles: ['admin'] } } }))
})

test('die Dienstgruppen: mindestens eine, nur „Gesamt“ darf ohne sein', () => {
  const validate = fieldOf('groups').validate!
  assert.equal(validate([1], { id: 'nord' }), true)
  assert.notEqual(validate([], { id: 'nord' }), true)
  assert.notEqual(validate(undefined, { id: 'nord' }), true)
  assert.notEqual(validate(null, { id: 'nord', data: { id: 'nord' } }), true)
  assert.equal(validate([], { id: 'all', data: { id: 'all' } }), true)
  assert.equal(validate([], { data: { id: 'all' } }), true)
})

test('die Kennung hat die Form eines Slugs', () => {
  const validate = fieldOf('id').validate!
  for (const ok of ['nord', 'bereich-2', 'a', 'all']) assert.equal(validate(ok, {}), true, ok)
  for (const bad of ['', 'Nord', '-x', 'a b', 'ä', 'x'.repeat(41), undefined]) assert.notEqual(validate(bad, {}), true, String(bad))
})

test('„Gesamt“ und zugewiesene Bereiche lassen sich nicht löschen', async () => {
  const remove = hook('beforeDelete')
  await assert.rejects(async () => remove({ id: 'all', req: areasReq(0) }))
  await assert.rejects(async () => remove({ id: 'nord', req: areasReq(2) }))
  await assert.doesNotReject(async () => remove({ id: 'nord', req: areasReq(0) }))
  // Ein liegen gebliebener Verweis ohne gespeicherte Zuweisung blockiert nicht
  await assert.doesNotReject(async () => remove({ id: 'nord', req: areasReq(0, 2) }))
})

test('eine Änderung oder das Löschen leert den Speicher der Bereiche', async () => {
  let docs = [{ id: 'nord', groups: [1] }]
  const payload = { find: async () => ({ docs }) } as unknown as Payload
  assert.deepEqual(await getAreaMap(payload), { nord: [1] })
  docs = [{ id: 'nord', groups: [1, 2] }]
  hook('afterChange')({ doc: {} })
  assert.deepEqual(await getAreaMap(payload), { nord: [1, 2] })
  docs = []
  hook('afterDelete')({ doc: {} })
  assert.deepEqual(await getAreaMap(payload), {})
})

test('Menüpunkt „Bereiche“ nur für Admin, das Formular ist das Standardformular', () => {
  const hidden = Areas.admin?.hidden as (args: { user: unknown }) => boolean
  assert.equal(hidden({ user: { roles: ['admin'] } }), false)
  assert.equal(hidden({ user: { roles: ['servicedesk'] } }), true)
  assert.equal(hidden({ user: null }), true)
  assert.equal(Areas.admin?.components?.views?.list, undefined)
})

test('die Zuweisung am Benutzer trägt Bereiche statt Haken und Gruppenliste', () => {
  const assignments = Users.fields.find((field) => 'name' in field && field.name === 'assignments') as { fields: { name: string; relationTo?: string; hasMany?: boolean }[] }
  const names = assignments.fields.map((field) => field.name)
  assert.deepEqual(names.sort(), ['areas', 'role'])
  const areas = assignments.fields.find((field) => field.name === 'areas')
  assert.equal(areas?.relationTo, 'areas')
  assert.equal(areas?.hasMany, true)
})

test('Dienstgruppen leeren beim Ändern und Löschen den Speicher der Bereiche', async () => {
  let docs = [{ id: 'nord', groups: [1] }]
  const payload = { find: async () => ({ docs }) } as unknown as Payload
  assert.deepEqual(await getAreaMap(payload), { nord: [1] })
  docs = [{ id: 'nord', groups: [] }]
  for (const fn of ServiceGroups.hooks?.afterChange ?? []) await (fn as Hook)({ doc: {}, req: {} })
  assert.deepEqual(await getAreaMap(payload), { nord: [] })
  docs = [{ id: 'nord', groups: [2] }]
  const req = { payload: { update: async () => ({}) } }
  for (const fn of ServiceGroups.hooks?.afterDelete ?? []) await (fn as Hook)({ doc: {}, id: 1, req })
  assert.deepEqual(await getAreaMap(payload), { nord: [2] })
})

test('Users beforeChange: jede Zuweisung bekommt eine Liste der Bereiche, damit kein alter Verweis der Zeile weiterlebt', async () => {
  const change = Users.hooks?.beforeChange?.[0] as Hook
  const data = { assignments: [{ role: 'servicedesk' }, { role: 'produktmanager', areas: ['nord'] }, { role: 'x', areas: null }] }
  const result = (await change({ data, originalDoc: {}, operation: 'create', req: {} })) as { assignments: { areas: unknown }[] }
  assert.deepEqual(result.assignments.map((assignment) => assignment.areas), [[], ['nord'], []])
  // Ohne Zuweisungen im Schreibvorgang bleibt alles unberührt
  const plain = { name: 'x' }
  assert.deepEqual(await change({ data: plain, originalDoc: {}, operation: 'create', req: {} }), { name: 'x' })
})
