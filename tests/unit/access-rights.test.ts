import { test, beforeEach } from 'node:test'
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
import { clearAreaCache } from '@/lib/areas-store'
import { clearMatrixCache } from '@/lib/rights-store'

// Zugriffshelfer über Rechte (Issue #314, Stufe 1). Die Helfer werden mit gefälschter Anfrage aufgerufen.
type AccessFn = (args: never) => unknown
const run = (fn: unknown, req: Record<string, unknown>, extra: Record<string, unknown> = {}) => (fn as AccessFn)({ req, ...extra } as never)

// Bereiche (Issue #328): `g<Nummer>` umfasst die Gruppe mit dieser Nummer. Die Sammlungen `roles` und `areas` liest die Fälschung aus.
const AREA_DOCS = [10, 20].map((id) => ({ id: `g${id}`, groups: [id] }))
const basePayload = { find: async ({ collection }: { collection: string }) => ({ docs: collection === 'areas' ? AREA_DOCS : [] }) } as unknown as Payload
const asUser = (user: object | null, payload: Payload = basePayload) => ({ user, payload })

beforeEach(() => {
  clearAreaCache()
  clearMatrixCache()
})
const admin = { id: 1, roles: ['admin'] }
const desk = { id: 2, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['g10'] }] }
const deskNoGroup = { id: 3, roles: ['servicedesk'] }
const pm = { id: 4, roles: ['produktmanager'], assignments: [{ role: 'produktmanager', areas: ['g20'] }] }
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

test('rightAccess: ServiceDesk darf Vorlagen, Produktmanager nicht', async () => {
  const access = rightAccess('templates.manage')
  assert.equal(await run(access, asUser(desk)), true)
  assert.equal(await run(access, asUser(pm)), false)
  assert.equal(await run(access, asUser(admin)), true)
  assert.equal(await run(access, asUser(null)), false)
})

test('rightAccess: im Testmodus nur anonyme Anfragen frei, Angemeldete unterliegen den Rechten', async () => {
  await withTestMode('true', async () => {
    assert.equal(await run(rightAccess('templates.manage'), asUser(null)), true)
    assert.equal(await run(rightAccess('templates.manage'), asUser(pm)), false)
  })
})

test('rightFieldAccess folgt denselben Regeln', async () => {
  const access = rightFieldAccess('subscribers.manage')
  assert.equal(await run(access, asUser(admin)), true)
  assert.equal(await run(access, asUser(desk)), false)
  await withTestMode('true', async () => assert.equal(await run(access, asUser(null)), true))
})

test('rightOnly: auch im Testmodus nie anonym', async () => {
  const access = rightOnly('users.manage')
  assert.equal(await run(access, asUser(admin)), true)
  assert.equal(await run(access, asUser(desk)), false)
  await withTestMode('true', async () => assert.equal(await run(access, asUser(null)), false))
})

test('rightOrSelf: Recht vorhanden alles, sonst nur der eigene Datensatz, ohne Anmeldung nichts', async () => {
  const access = rightOrSelf('users.manage')
  assert.equal(await run(access, asUser(admin)), true)
  assert.deepEqual(await run(access, asUser(desk)), { id: { equals: 2 } })
  assert.equal(await run(access, asUser(null)), false)
})

test('groupScopedRead: ohne Anmeldung und ohne das Recht öffentlich, sonst auf den Bereich begrenzt', async () => {
  const read = groupScopedRead('incidents.read')
  assert.equal(await run(read, asUser(null)), true)
  assert.equal(await run(read, asUser(admin)), true)
  assert.equal(await run(read, asUser(nobody)), true)
  assert.deepEqual(await run(read, asUser(desk)), { 'affectedServices.group': { in: [10] } })
  assert.equal(await run(read, asUser(deskNoGroup)), false)
  assert.equal(await run(read, asUser({ id: 6, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })), true)
})

test('groupScopedRead: wer das Recht in der Matrix nicht trägt, liest öffentlich', async () => {
  const read = groupScopedRead('incidents.read', { servicedesk: [] })
  assert.equal(await run(read, asUser(desk)), true)
})

// Dienste 1 und 2 gehören zu Gruppe 10, Dienst 3 zu Gruppe 20.
const payloadFor = (affected: number[]): Payload =>
  ({
    findByID: async () => ({ affectedServices: affected }),
    find: async ({ collection, where }: { collection: string; where: { id: { in: string[] } } }) => ({
      // Sammlung der Rollen leer: es gilt die Vorgabematrix
      docs: collection === 'roles' ? [] : collection === 'areas' ? AREA_DOCS : where.id.in.map((id) => ({ id: Number(id), group: Number(id) <= 2 ? 10 : 20 })),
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

test('groupScopedWrite: Sammelaktion ohne Kennung nur Admin und der Bereich „Gesamt“', async () => {
  const write = groupScopedWrite('incidents', 'incidents.write')
  assert.equal(await run(write, asUser(desk, payloadFor([1]))), false)
  assert.equal(await run(write, asUser({ id: 6, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] }, payloadFor([1]))), true)
})

test('notificationScopedRead: ServiceDesk auf den Bereich begrenzt, Produktmanager nichts', async () => {
  assert.deepEqual(await run(notificationScopedRead(), asUser(desk)), {
    or: [
      { 'relatedIncident.affectedServices.group': { in: [10] } },
      { 'relatedMaintenance.affectedServices.group': { in: [10] } },
    ],
  })
  assert.equal(await run(notificationScopedRead(), asUser(pm)), false)
  assert.equal(await run(notificationScopedRead(), asUser(admin)), true)
})

test('statusEventsRead: Produktmanager auf den Bereich begrenzt, ServiceDesk nichts', async () => {
  assert.deepEqual(await run(statusEventsRead(), asUser(pm)), { 'service.group': { in: [20] } })
  assert.equal(await run(statusEventsRead(), asUser(desk)), false)
  assert.equal(await run(statusEventsRead(), asUser(admin)), true)
})

test('rightOnlyField: nur mit dem Recht, auch im Testmodus nie anonym', async () => {
  const access = rightOnlyField('settings.manage')
  assert.equal(await run(access, asUser(admin)), true)
  assert.equal(await run(access, asUser(desk)), false)
  assert.equal(await run(access, asUser(pm)), false)
  await withTestMode('true', async () => assert.equal(await run(access, asUser(null)), false))
})

test('Einstellungen: nur Admin hat die Rechte settings.manage, report-settings.manage und ticker.manage', async () => {
  for (const right of ['settings.manage', 'report-settings.manage', 'ticker.manage'] as const) {
    assert.equal(await run(rightAccess(right), asUser(admin)), true)
    assert.equal(await run(rightAccess(right), asUser(desk)), false)
    assert.equal(await run(rightAccess(right), asUser(pm)), false)
  }
})

test('groupScopedRead: eine Gruppe in keinem Bereich bleibt verborgen, ein erweiterter Bereich wirkt nach dem Leeren des Speichers sofort', async () => {
  const read = groupScopedRead('incidents.read')
  const docs = [{ id: 'g10', groups: [10] }]
  const payload = { find: async ({ collection }: { collection: string }) => ({ docs: collection === 'areas' ? docs : [] }) } as unknown as Payload
  assert.deepEqual(await run(read, asUser(desk, payload)), { 'affectedServices.group': { in: [10] } })
  docs[0] = { id: 'g10', groups: [10, 30] }
  clearAreaCache()
  assert.deepEqual(await run(read, asUser(desk, payload)), { 'affectedServices.group': { in: [10, 30] } })
  // Ein Bereich, den die Sammlung nicht mehr kennt, ergibt keinen Zugriff statt eines Fehlers
  docs.length = 0
  clearAreaCache()
  assert.equal(await run(read, asUser(desk, payload)), false)
})
