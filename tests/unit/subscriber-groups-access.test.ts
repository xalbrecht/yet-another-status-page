import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import type { Access, FieldAccess } from 'payload'
import { SubscriberGroups } from '@/collections/SubscriberGroups'

const original = process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
afterEach(() => {
  if (original === undefined) delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  else process.env.PAYLOAD_PUBLIC_ALLOW_WRITES = original
})

const ask = (access: Access | FieldAccess | undefined, user: unknown) => (access as (args: unknown) => unknown)({ req: { user } })
const writes = ['create', 'update', 'delete'] as const
const desk = { id: 1, roles: ['servicedesk'] }
const pm = { id: 2, roles: ['produktmanager'] }

test('Abonnentengruppen sind ohne Anmeldung weder les- noch schreibbar', async () => {
  delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  for (const operation of ['read', ...writes] as const) assert.equal(await ask(SubscriberGroups.access?.[operation], null), false, operation)
})

test('ServiceDesk und Admin verwalten Gruppen, der Produktmanager liest nur ihre Namen', async () => {
  delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  for (const operation of writes) {
    assert.equal(await ask(SubscriberGroups.access?.[operation], desk), true, operation)
    assert.equal(await ask(SubscriberGroups.access?.[operation], { id: 3, roles: ['admin'] }), true, operation)
    assert.equal(await ask(SubscriberGroups.access?.[operation], pm), false, operation)
  }
  // Der Produktmanager schreibt Wartungen und muss dort eine Gruppe wählen können
  assert.equal(await ask(SubscriberGroups.access?.read, pm), true)
  assert.equal(await ask(SubscriberGroups.access?.read, { id: 4, roles: [] }), false)
})

test('Mitglieder sieht nur, wer Abonnenten verwalten darf', async () => {
  delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  const members = SubscriberGroups.fields.find((field) => 'name' in field && field.name === 'members') as { access?: { read?: FieldAccess } }
  assert.equal(await ask(members.access?.read, desk), false)
  assert.equal(await ask(members.access?.read, { id: 3, roles: ['admin'] }), true)
})
