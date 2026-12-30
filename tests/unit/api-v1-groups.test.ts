import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Service, ServiceGroup } from '@/payload-types'
import { serializeGroupList, serializeServiceGroups } from '@/delivery/api/v1/serializers'
import { groupSchema, serviceGroupSchema } from '@/delivery/api/v1/schemas'
import { buildOpenApiDocument } from '@/delivery/api/v1/openapi'

const gruppe = (id: number, slug: string, extra: Partial<ServiceGroup> = {}) =>
  ({ id, name: `Gruppe ${slug}`, slug, icon: 'Server', updatedAt: '', createdAt: '', ...extra }) as unknown as ServiceGroup
const dienst = (id: number, slug: string, group: ServiceGroup, status: Service['status'] = 'operational') =>
  ({ id, slug, name: slug, status, group, startsAt: '2026-01-01', updatedAt: '2026-11-19T10:00:00.000Z', createdAt: '' }) as unknown as Service

test('/groups: Kennung, Name, Beschreibung, Symbol, Status und Anzahl je Gruppe', () => {
  const a = gruppe(1, 'a', { description: 'Beschreibung', icon: 'Database' })
  const result = serializeGroupList([a], [dienst(1, 'x', a), dienst(2, 'y', a, 'partial'), dienst(3, 'z', a, 'degraded')])
  assert.deepEqual(result, [
    { slug: 'a', name: 'Gruppe a', description: 'Beschreibung', icon: 'Database', status: 'partial', serviceCount: 3 },
  ])
  assert.doesNotThrow(() => groupSchema.parse(result[0]))
})

test('/groups: Gruppe ohne Dienste fehlt wie auf der Seite', () => {
  const a = gruppe(1, 'a')
  const b = gruppe(2, 'b')
  const result = serializeGroupList([a, b], [dienst(1, 'x', b)])
  assert.deepEqual(result.map((g) => g.slug), ['b'])
})

test('/groups: Reihenfolge der Gruppen bleibt, Dienste anderer Gruppen zählen nicht', () => {
  const a = gruppe(1, 'a')
  const b = gruppe(2, 'b')
  const result = serializeGroupList([b, a], [dienst(1, 'x', a), dienst(2, 'y', b), dienst(3, 'z', b)])
  assert.deepEqual(result.map((g) => [g.slug, g.serviceCount]), [['b', 2], ['a', 1]])
})

test('/groups: Dienst mit Verweis auf die Kennung statt Dokument zählt zur Gruppe', () => {
  const a = gruppe(1, 'a')
  const mitKennung = { ...dienst(1, 'x', a), group: 1 } as unknown as Service
  assert.equal(serializeGroupList([a], [mitKennung])[0].serviceCount, 1)
})

test('/status: serviceGroups tragen das Symbol, Standard bei fehlendem Wert', () => {
  const a = gruppe(1, 'a', { icon: 'Cloud' })
  const b = gruppe(2, 'b', { icon: undefined })
  const result = serializeServiceGroups([a, b], [dienst(1, 'x', a), dienst(2, 'y', b)], new Set())
  assert.deepEqual(result.map((g) => g.icon), ['Cloud', 'LayoutGrid'])
  assert.doesNotThrow(() => serviceGroupSchema.parse(result[0]))
})

test('OpenAPI nennt den Abruf /groups und das Schema Group', () => {
  const doc = buildOpenApiDocument('Test') as unknown as {
    paths: Record<string, { get?: unknown; post?: unknown }>
    components: { schemas: Record<string, { properties: Record<string, unknown>; required: string[] }> }
  }
  assert.ok(doc.paths['/groups']?.get, '/groups fehlt')
  assert.equal(doc.paths['/groups'].post, undefined)
  const schema = doc.components.schemas.Group
  assert.ok(schema, 'Schema Group fehlt')
  for (const name of ['slug', 'name', 'description', 'icon', 'status', 'serviceCount']) {
    assert.ok(schema.properties[name], `${name} fehlt`)
    assert.ok(schema.required.includes(name), `${name} ist nicht Pflicht`)
  }
  assert.ok(doc.components.schemas.ServiceGroup.properties.icon, 'icon fehlt in ServiceGroup')
})
