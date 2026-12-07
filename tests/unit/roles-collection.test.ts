import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import type { Field } from 'payload'
import { Roles } from '@/collections/Roles'
import { Users } from '@/collections/Users'
import { clearMatrixCache } from '@/lib/rights-store'
import { ta } from '@/lib/i18n/admin'

beforeEach(() => clearMatrixCache())

type Hook = (args: Record<string, unknown>) => unknown
const hook = (name: 'beforeChange' | 'beforeDelete') => Roles.hooks?.[name]?.[0] as Hook
const rolesReq = (users: number, assignments = 0) => ({
  payload: { count: async ({ where }: { where: object }) => ({ totalDocs: JSON.stringify(where).includes('assignments') ? assignments : users }) },
})

const fieldOf = (name: string): Field & { validate?: (value: unknown, options: unknown) => unknown } =>
  Roles.fields.find((field) => 'name' in field && field.name === name) as never

test('Rollen definiert nur der Admin, jede Rolle des Admin-Bereichs liest sie, anonym nichts', async () => {
  const ask = (op: 'read' | 'create' | 'update' | 'delete', user: unknown) => (Roles.access?.[op] as Hook)({ req: { user } })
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

test('die Rolle Admin lässt sich nicht ändern, andere schon', () => {
  const change = hook('beforeChange')
  assert.throws(() => change({ data: {}, originalDoc: { id: 'admin' }, operation: 'update' }))
  assert.doesNotThrow(() => change({ data: {}, originalDoc: { id: 'servicedesk' }, operation: 'update' }))
  assert.doesNotThrow(() => change({ data: { id: 'admin' }, operation: 'create' }))
})

test('Grundrollen und Rollen mit Benutzern lassen sich nicht löschen', async () => {
  const remove = hook('beforeDelete')
  for (const id of ['admin', 'servicedesk', 'produktmanager']) await assert.rejects(async () => remove({ id, req: rolesReq(0) }), id)
  await assert.rejects(async () => remove({ id: 'schicht', req: rolesReq(2) }))
  await assert.doesNotReject(async () => remove({ id: 'schicht', req: rolesReq(0) }))
  // Eine übrig gebliebene Zuweisung (Pflichtfeld Rolle) blockiert ebenso, mit klarer Meldung statt Datenbankfehler
  await assert.rejects(async () => remove({ id: 'schicht', req: rolesReq(0, 1) }))
})

test('die Kennung hat die Form eines Slugs', () => {
  const validate = fieldOf('id').validate!
  for (const ok of ['schicht', 'dienst-2', 'a']) assert.equal(validate(ok, {}), true, ok)
  for (const bad of ['', 'Schicht', '-x', 'a b', 'ä', 'x'.repeat(41), undefined]) assert.notEqual(validate(bad, {}), true, String(bad))
})

test('die Rechte einer Rolle müssen im Katalog stehen', () => {
  const validate = fieldOf('rights').validate!
  assert.equal(validate(['incidents.read', 'media.manage'], {}), true)
  assert.equal(validate([], {}), true)
  assert.equal(validate(undefined, {}), true)
  assert.notEqual(validate(['incidents.read', 'gibt-es-nicht'], {}), true)
})

test('Menüpunkt und Seite „Rollen und Rechte“ nur für Admin, Listenansicht ist der Dialog', () => {
  assert.notEqual(Roles.admin?.group, false)
  const hidden = Roles.admin?.hidden as (args: { user: unknown }) => boolean
  assert.equal(typeof hidden, 'function')
  assert.equal(hidden({ user: { roles: ['admin'] } }), false)
  assert.equal(hidden({ user: { roles: ['servicedesk'] } }), true)
  assert.equal(hidden({ user: { roles: ['servicedesk', 'admin'] } }), false)
  assert.equal(hidden({ user: null }), true)
  // Rollen als Dokumente (so liefert sie die Anmeldung)
  assert.equal(hidden({ user: { roles: [{ id: 'admin' }] } }), false)
  assert.equal(hidden({ user: { roles: [{ id: 'servicedesk' }] } }), true)
  assert.equal(Roles.admin?.components?.views?.list?.Component, '@/components/admin/roles#RolesAdminView')
})

const userHook = (name: 'beforeChange' | 'beforeDelete', index = 0) => Users.hooks?.[name]?.[index] as Hook
const adminDoc = { id: 7, roles: ['admin'] }
const usersReq = (actor: unknown, others = 1) => ({
  user: actor,
  payload: {
    findByID: async () => adminDoc,
    count: async () => ({ totalDocs: others }),
    find: async () => ({ docs: [{ id: 'verwalter', rights: ['users.manage', 'incidents.read'] }, { id: 'betrieb', rights: ['users.manage', 'incidents.read', 'settings.manage'] }, { id: 'lesen', rights: ['incidents.read'] }] }),
  },
})

test('users.manage ohne Admin ändert kein Konto mit Admin-Rolle, ein Admin und das Konto selbst schon', async () => {
  const change = userHook('beforeChange', 0)
  const call = (actor: unknown) => change({ data: { email: 'neu@example.invalid' }, originalDoc: adminDoc, operation: 'update', req: usersReq(actor) })
  await assert.rejects(async () => call({ id: 2, roles: ['servicedesk'] }))
  await assert.rejects(async () => call({ id: 2, roles: [] }))
  await assert.doesNotReject(async () => call({ id: 3, roles: ['admin'] }))
  await assert.doesNotReject(async () => call({ id: 7, roles: ['admin'] }))
  await assert.doesNotReject(async () => call(undefined))
})

test('ein Konto ohne Admin-Rolle ändert jeder mit users.manage', async () => {
  const change = userHook('beforeChange', 0)
  await assert.doesNotReject(async () =>
    change({ data: {}, originalDoc: { id: 8, roles: ['servicedesk'] }, operation: 'update', req: usersReq({ id: 2, roles: ['servicedesk'] }) }),
  )
})

test('Löschen: ein Konto mit Admin-Rolle löscht nur ein Admin, der letzte Admin nie', async () => {
  const remove = userHook('beforeDelete')
  await assert.rejects(async () => remove({ id: 7, req: usersReq({ id: 2, roles: ['servicedesk'] }) }))
  await assert.doesNotReject(async () => remove({ id: 7, req: usersReq({ id: 3, roles: ['admin'] }, 1) }))
  await assert.rejects(async () => remove({ id: 7, req: usersReq({ id: 3, roles: ['admin'] }, 0) }))
})

test('der letzte Admin verliert die Rolle nicht, auch nicht mit Rollen als Dokumente', async () => {
  const change = userHook('beforeChange', 0)
  const call = (roles: unknown[], others: number) =>
    change({ data: { roles }, originalDoc: adminDoc, operation: 'update', req: usersReq({ id: 7, roles: ['admin'] }, others) })
  await assert.rejects(async () => call(['servicedesk'], 0))
  await assert.doesNotReject(async () => call([{ id: 'admin' }], 0))
  await assert.doesNotReject(async () => call(['servicedesk'], 1))
})

test('der letzte Admin verliert die Rolle auch nicht mit roles: null', async () => {
  const change = userHook('beforeChange', 0)
  const call = (roles: unknown, others: number) =>
    change({ data: { roles }, originalDoc: adminDoc, operation: 'update', req: usersReq({ id: 7, roles: ['admin'] }, others) })
  await assert.rejects(async () => call(null, 0))
  await assert.rejects(async () => call([], 0))
  await assert.doesNotReject(async () => call(null, 1))
})

test('Rollen und Zuweisungen setzt nur der Admin', async () => {
  for (const name of ['roles', 'assignments']) {
    const field = Users.fields.find((f) => 'name' in f && f.name === name) as { access?: Record<string, Hook> }
    for (const op of ['create', 'update']) {
      assert.equal(await field.access![op]!({ req: { user: { id: 1, roles: ['admin'] } } }), true, `${name}.${op} Admin`)
      assert.equal(await field.access![op]!({ req: { user: { id: 1, roles: ['servicedesk'] } } }), false, `${name}.${op} ServiceDesk`)
    }
  }
})

test('das Feld matrix ist nur lesbar und füllt sich nur im eigenen Datensatz', async () => {
  const field = Users.fields.find((f) => 'name' in f && f.name === 'matrix') as { virtual?: boolean; access?: Record<string, Hook>; hooks?: { afterRead?: Hook[] } }
  assert.equal(field.virtual, true)
  assert.equal(field.access!.update!({}), false)
  const read = field.hooks!.afterRead![0]!
  const req = { user: { id: 1 }, payload: { find: async () => ({ docs: [{ id: 'servicedesk', rights: ['media.manage'] }] }) } }
  assert.equal(await read({ siblingData: { id: 2, roles: ['servicedesk'] }, req }), undefined)
  assert.deepEqual(await read({ siblingData: { id: 1, roles: ['servicedesk', { id: 'schicht' }] }, req }), { servicedesk: ['media.manage'], schicht: [] })
  // Eine Rolle namens constructor liefert keine Funktion aus der Objektkette
  assert.deepEqual(await read({ siblingData: { id: 1, roles: ['constructor'] }, req }), { constructor: [] })
})

test('users.manage ändert nur Konten, deren Rechte der Ausführende selbst hat', async () => {
  const change = userHook('beforeChange', 0)
  const call = (target: unknown, actor: unknown) => change({ data: { password: 'Neu-12345678' }, originalDoc: target, operation: 'update', req: usersReq(actor) })
  const manager = { id: 2, roles: ['verwalter'] }
  // Ziel mit mehr Rechten (settings.manage fehlt dem Ausführenden): verweigert
  await assert.rejects(async () => call({ id: 9, roles: ['betrieb'] }, manager))
  await assert.rejects(async () => call({ id: 9, roles: ['verwalter', 'betrieb'] }, manager))
  // Ziel mit Teilmenge der Rechte, ohne Rolle, oder mit gleicher Rolle: erlaubt
  await assert.doesNotReject(async () => call({ id: 9, roles: ['lesen'] }, manager))
  await assert.doesNotReject(async () => call({ id: 9, roles: [] }, manager))
  await assert.doesNotReject(async () => call({ id: 9, roles: ['verwalter'] }, manager))
  // Ausführender mit mehr Rechten darf die Teilmenge ändern, nicht umgekehrt
  await assert.doesNotReject(async () => call({ id: 9, roles: ['verwalter'] }, { id: 3, roles: ['betrieb'] }))
  await assert.rejects(async () => call({ id: 9, roles: ['betrieb'] }, { id: 3, roles: ['verwalter'] }))
  // Das eigene Konto bleibt änderbar
  await assert.doesNotReject(async () => call({ id: 2, roles: ['verwalter'] }, manager))
})

test('Löschen folgt derselben Regel wie Ändern', async () => {
  const remove = userHook('beforeDelete')
  const req = (actor: unknown, target: unknown) => ({ ...usersReq(actor), payload: { ...usersReq(actor).payload, findByID: async () => target } })
  await assert.rejects(async () => remove({ id: 9, req: req({ id: 2, roles: ['verwalter'] }, { id: 9, roles: ['betrieb'] }) }))
  await assert.doesNotReject(async () => remove({ id: 9, req: req({ id: 2, roles: ['verwalter'] }, { id: 9, roles: ['lesen'] }) }))
})

test('eine Rolle mit groups.assign braucht users.manage', () => {
  const change = hook('beforeChange')
  assert.throws(
    () => change({ data: { rights: ['groups.assign'] }, originalDoc: { id: 'servicedesk' }, operation: 'update' }),
    (error: { status?: number; message?: string }) => error.status === 409 && error.message === ta('A role with “Assign service groups to users” also needs “Users”.'),
  )
  assert.throws(() => change({ data: { id: 'x', rights: ['groups.assign'] }, operation: 'create' }))
  assert.doesNotThrow(() => change({ data: { rights: ['groups.assign', 'users.manage'] }, originalDoc: { id: 'servicedesk' }, operation: 'update' }))
  assert.doesNotThrow(() => change({ data: { name: 'Neu' }, originalDoc: { id: 'servicedesk' }, operation: 'update' }))
})
