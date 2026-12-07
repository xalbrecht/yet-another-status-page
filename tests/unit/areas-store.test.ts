import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import type { Payload } from 'payload'
import { areaMapFrom, areasFor, clearAreaCache, ensureBuiltInAreas, getAreaMap } from '@/lib/areas-store'

beforeEach(() => clearAreaCache())

type AreaDoc = { id: string; name?: string; groups?: (number | { id: number })[] | null }

/** Gefälschte Payload-Instanz: `find` liefert die Bereiche, `create` merkt sie sich. */
function fakePayload(initial: AreaDoc[]) {
  const areas = [...initial]
  const calls = { find: 0, create: [] as string[] }
  const payload = {
    find: async () => {
      calls.find += 1
      return { docs: [...areas] }
    },
    create: async ({ data }: { data: AreaDoc }) => {
      calls.create.push(data.id)
      areas.push(data)
      return data
    },
    findByID: async ({ id }: { id: string }) => areas.find((area) => area.id === id) ?? null,
  } as unknown as Payload
  return { payload, calls, areas }
}

test('areaMapFrom: lässt „all“ weg und wandelt Gruppen in Zahlen', () => {
  const map = areaMapFrom([
    { id: 'all', groups: [] },
    { id: 'nord', groups: [{ id: 3 }, 4] },
    { id: 'leer', groups: null },
  ])
  assert.deepEqual(map, { nord: [3, 4], leer: [] })
  assert.equal(Object.hasOwn(map, 'all'), false)
})

test('areaMapFrom: ein Bereich namens __proto__ ändert die Karte nicht', () => {
  const map = areaMapFrom([{ id: '__proto__', groups: [1] }])
  assert.equal(Object.getPrototypeOf(map), Object.prototype)
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
})

test('getAreaMap: liest die Bereiche einmal und hält sie kurz im Speicher', async () => {
  const { payload, calls } = fakePayload([{ id: 'nord', groups: [1, 2] }])
  const first = await getAreaMap(payload)
  const second = await getAreaMap(payload)
  assert.equal(calls.find, 1)
  assert.equal(first, second)
  assert.deepEqual(first, { nord: [1, 2] })
})

test('clearAreaCache: eine Änderung wirkt sofort', async () => {
  const { payload, areas } = fakePayload([{ id: 'nord', groups: [1] }])
  assert.deepEqual(await getAreaMap(payload), { nord: [1] })
  areas[0] = { id: 'nord', groups: [1, 2] }
  clearAreaCache()
  assert.deepEqual(await getAreaMap(payload), { nord: [1, 2] })
})

test('getAreaMap: ein Datenbankfehler wird nicht verschluckt und nicht gespeichert', async () => {
  let fail = true
  const payload = {
    find: async () => {
      if (fail) throw new Error('db down')
      return { docs: [{ id: 'nord', groups: [1] }] }
    },
  } as unknown as Payload
  await assert.rejects(() => getAreaMap(payload), /db down/)
  fail = false
  assert.deepEqual(await getAreaMap(payload), { nord: [1] })
})

test('areasFor: eine übergebene Karte hat Vorrang, ohne Payload ist sie leer', async () => {
  const own = { nord: [1] }
  assert.equal(await areasFor({}, own), own)
  assert.deepEqual(await areasFor(undefined), {})
  assert.deepEqual(await areasFor({}), {})
  const { payload } = fakePayload([{ id: 'sued', groups: [2] }])
  assert.deepEqual(await areasFor({ payload }), { sued: [2] })
})

test('ensureBuiltInAreas: legt „all“ mit dem Namen Gesamt an und lässt eine vorhandene Zeile unverändert', async () => {
  const { payload, calls, areas } = fakePayload([])
  await ensureBuiltInAreas(payload)
  assert.deepEqual(calls.create, ['all'])
  assert.equal(areas[0]?.name, 'Gesamt')
  calls.create.length = 0
  await ensureBuiltInAreas(payload)
  assert.deepEqual(calls.create, [])
})

test('ensureBuiltInAreas: war eine zweite Instanz schneller, wirft es nicht', async () => {
  const stored: AreaDoc[] = []
  const payload = {
    find: async () => ({ docs: [] }),
    create: async () => {
      stored.push({ id: 'all' })
      throw new Error('duplicate key')
    },
    findByID: async () => stored[0] ?? null,
  } as unknown as Payload
  await ensureBuiltInAreas(payload)
})
