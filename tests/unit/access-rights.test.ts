import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Payload } from 'payload'
import {
  groupScopedRead,
  groupScopedWrite,
  notificationScopedRead,
  rightAccess,
  rightFieldAccess,
  rightOnly,
  rightOnlyField,
  rightOrSelf,
  statusEventsRead,
} from '@/lib/access'

// Zugriffshelfer über Rechte (Issue #314, Stufe 1). Die Helfer werden mit gefälschter Anfrage aufgerufen.
type AccessFn = (args: never) => unknown
const run = (fn: unknown, req: Record<string, unknown>, extra: Record<string, unknown> = {}) => (fn as AccessFn)({ req, ...extra } as never)

const asUser = (user: object | null, payload?: Payload) => ({ user, payload })
const admin = { id: 1, roles: ['admin'] }
const desk = { id: 2, roles: ['servicedesk'], servicedeskGruppen: [10] }
const deskNoGroup = { id: 3, roles: ['servicedesk'] }
const pm = { id: 4, roles: ['produktmanager'], produktmanagerGruppen: [20] }
const nobody = { id: 5, roles: [] }

const withTestMode = async (value: string | undefined, fn: () => unknown) => {
  const before = process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  if (value === undefined) delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  else process.env.PAYLOAD_PUBLIC_ALLOW_WRITES = value
  try {
    return await fn()
  } finally {
    if (before === undefined) delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
    else process.env.PAYLOAD_PUBLIC_ALLOW_WRITES = before
  }
}

test('rightAccess: ServiceDesk darf Vorlagen, Produktmanager nicht', () => {
  const access = rightAccess('templates.manage')
  assert.equal(run(access, asUser(desk)), true)
  assert.equal(run(access, asUser(pm)), false)
  assert.equal(run(access, asUser(admin)), true)
  assert.equal(run(access, asUser(null)), false)
})

test('rightAccess: im Testmodus nur anonyme Anfragen frei, Angemeldete unterliegen den Rechten', async () => {
  await withTestMode('true', () => {
    assert.equal(run(rightAccess('templates.manage'), asUser(null)), true)
    assert.equal(run(rightAccess('templates.manage'), asUser(pm)), false)
  })
})

test('rightFieldAccess folgt denselben Regeln', async () => {
  const access = rightFieldAccess('subscribers.manage')
  assert.equal(run(access, asUser(admin)), true)
  assert.equal(run(access, asUser(desk)), false)
  await withTestMode('true', () => assert.equal(run(access, asUser(null)), true))
})

test('rightOnly: auch im Testmodus nie anonym', async () => {
  const access = rightOnly('users.manage')
  assert.equal(run(access, asUser(admin)), true)
  assert.equal(run(access, asUser(desk)), false)
  await withTestMode('true', () => assert.equal(run(access, asUser(null)), false))
})

test('rightOrSelf: Recht vorhanden alles, sonst nur der eigene Datensatz, ohne Anmeldung nichts', () => {
  const access = rightOrSelf('users.manage')
  assert.equal(run(access, asUser(admin)), true)
  assert.deepEqual(run(access, asUser(desk)), { id: { equals: 2 } })
  assert.equal(run(access, asUser(null)), false)
})

test('groupScopedRead: ohne Anmeldung und ohne das Recht öffentlich, sonst auf den Bereich begrenzt', () => {
  const read = groupScopedRead('incidents.read')
  assert.equal(run(read, asUser(null)), true)
  assert.equal(run(read, asUser(admin)), true)
  assert.equal(run(read, asUser(nobody)), true)
  assert.deepEqual(run(read, asUser(desk)), { 'affectedServices.group': { in: [10] } })
  assert.equal(run(read, asUser(deskNoGroup)), false)
  assert.equal(run(read, asUser({ id: 6, roles: ['servicedesk'], servicedeskAlleGruppen: true })), true)
})

test('groupScopedRead: wer das Recht in der Matrix nicht trägt, liest öffentlich', () => {
  const read = groupScopedRead('incidents.read', { servicedesk: [] })
  assert.equal(run(read, asUser(desk)), true)
})

// Dienste 1 und 2 gehören zu Gruppe 10, Dienst 3 zu Gruppe 20.
const payloadFor = (affected: number[]): Payload =>
  ({
    findByID: async () => ({ affectedServices: affected }),
    find: async ({ where }: { where: { id: { in: string[] } } }) => ({
      docs: where.id.in.map((id) => ({ id: Number(id), group: Number(id) <= 2 ? 10 : 20 })),
    }),
  }) as unknown as Payload

test('groupScopedWrite: Störung nur, wenn alle Dienste im Bereich liegen', async () => {
  const write = groupScopedWrite('incidents', 'incidents.write')
  assert.equal(await run(write, asUser(desk, payloadFor([1, 2])), { id: 7 }), true)
  assert.equal(await run(write, asUser(desk, payloadFor([1, 3])), { id: 7 }), false)
  assert.equal(await run(write, asUser(admin, payloadFor([3])), { id: 7 }), true)
})

test('groupScopedWrite: Produktmanager ändert keine Störungen, aber Wartungen seines Bereichs', async () => {
  assert.equal(await run(groupScopedWrite('incidents', 'incidents.write'), asUser(pm, payloadFor([3])), { id: 7 }), false)
  assert.equal(await run(groupScopedWrite('maintenances', 'maintenances.write'), asUser(pm, payloadFor([3])), { id: 7 }), true)
})

test('groupScopedWrite: Sammelaktion ohne Kennung nur Admin und Bereich „alle“', async () => {
  const write = groupScopedWrite('incidents', 'incidents.write')
  assert.equal(await run(write, asUser(desk, payloadFor([1]))), false)
  assert.equal(await run(write, asUser({ id: 6, roles: ['servicedesk'], servicedeskAlleGruppen: true }, payloadFor([1]))), true)
})

test('notificationScopedRead: ServiceDesk auf den Bereich begrenzt, Produktmanager nichts', () => {
  assert.deepEqual(run(notificationScopedRead, asUser(desk)), {
    or: [
      { 'relatedIncident.affectedServices.group': { in: [10] } },
      { 'relatedMaintenance.affectedServices.group': { in: [10] } },
    ],
  })
  assert.equal(run(notificationScopedRead, asUser(pm)), false)
  assert.equal(run(notificationScopedRead, asUser(admin)), true)
})

test('statusEventsRead: Produktmanager auf den Bereich begrenzt, ServiceDesk nichts', () => {
  assert.deepEqual(run(statusEventsRead, asUser(pm)), { 'service.group': { in: [20] } })
  assert.equal(run(statusEventsRead, asUser(desk)), false)
  assert.equal(run(statusEventsRead, asUser(admin)), true)
})

test('rightOnlyField: nur mit dem Recht, auch im Testmodus nie anonym', async () => {
  const access = rightOnlyField('settings.manage')
  assert.equal(run(access, asUser(admin)), true)
  assert.equal(run(access, asUser(desk)), false)
  assert.equal(run(access, asUser(pm)), false)
  await withTestMode('true', () => assert.equal(run(access, asUser(null)), false))
})

test('Einstellungen: nur Admin hat die Rechte settings.manage und report-settings.manage', () => {
  for (const right of ['settings.manage', 'report-settings.manage'] as const) {
    assert.equal(run(rightAccess(right), asUser(admin)), true)
    assert.equal(run(rightAccess(right), asUser(desk)), false)
    assert.equal(run(rightAccess(right), asUser(pm)), false)
  }
})
