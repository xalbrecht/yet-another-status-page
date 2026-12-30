import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Service, ServiceGroup } from '@/payload-types'
import type { LagebildData } from '@/lib/lagebild'
import { floorAvailability, serializeAvailability } from '@/delivery/api/v1/serializers'
import { availabilityQuerySchema, availabilitySchema } from '@/delivery/api/v1/schemas'
import { parseQuery, ProblemError } from '@/delivery/api/v1/respond'
import { buildOpenApiDocument } from '@/delivery/api/v1/openapi'
import { formatAvailability } from '@/lib/availability'

const gruppe = (id: number, slug: string) => ({ id, slug, name: `Gruppe ${slug}` }) as unknown as ServiceGroup
const dienst = (id: number, slug: string) => ({ id, slug, name: `Dienst ${slug}` }) as unknown as Service

/** Nur die Teile des Lagebilds, die die Schnittstelle liest. */
const lagebild = (groups: Array<{ id: string; availability: number | null; services: Array<{ id: string; availability: number | null }> }>, periodDays = 14) =>
  ({
    periodDays,
    groups: groups.map((g) => ({
      id: g.id,
      name: `Gruppe ${g.id}`,
      availability: g.availability,
      services: g.services.map((s) => ({ id: s.id, name: `Dienst ${s.id}`, availability: s.availability })),
    })),
  }) as unknown as LagebildData

const AT = Date.UTC(2026, 11, 17, 10, 0, 0)

test('Wert wie auf der Seite: auf zwei Stellen abgerundet, 99,996 wird nicht 100', () => {
  assert.equal(floorAvailability(99.996), 99.99)
  assert.equal(floorAvailability(99.874), 99.87)
  assert.equal(floorAvailability(100), 100)
  assert.equal(floorAvailability(0), 0)
  assert.equal(floorAvailability(null), null)
})

test('der Wert der Schnittstelle gleicht dem Text der Seite', () => {
  for (const value of [99.996, 99.874, 100, 87.5, 0.004, 33.333333]) {
    const page = formatAvailability(value, 'en-US').replace(' %', '')
    assert.equal(floorAvailability(value)?.toFixed(2), page, String(value))
  }
})

test('Gruppen und Dienste mit slug, Zeitraum und Rechenstand', () => {
  const result = serializeAvailability(
    lagebild([{ id: '1', availability: 99.5, services: [{ id: '10', availability: 100 }, { id: '11', availability: null }] }], 30),
    AT,
    [gruppe(1, 'kern')],
    [dienst(10, 'api'), dienst(11, 'web')],
  )
  assert.deepEqual(result, {
    periodDays: 30,
    computedAt: '2026-12-17T10:00:00.000Z',
    groups: [
      {
        slug: 'kern',
        name: 'Gruppe 1',
        availability: 99.5,
        services: [
          { slug: 'api', name: 'Dienst 10', availability: 100 },
          { slug: 'web', name: 'Dienst 11', availability: null },
        ],
      },
    ],
  })
  assert.doesNotThrow(() => availabilitySchema.parse(result))
})

test('Gruppe oder Dienst ohne Kennung (inzwischen gelöscht) fällt weg', () => {
  const result = serializeAvailability(
    lagebild([
      { id: '1', availability: 100, services: [{ id: '10', availability: 100 }, { id: '99', availability: 100 }] },
      { id: '2', availability: 100, services: [{ id: '20', availability: 100 }] },
    ]),
    AT,
    [gruppe(1, 'kern')],
    [dienst(10, 'api'), dienst(20, 'x')],
  )
  assert.deepEqual(result.groups.map((g) => [g.slug, g.services.map((s) => s.slug)]), [['kern', ['api']]])
})

test('period: Vorgabe 14, feste Stufen, alles andere ist 400', () => {
  const parse = (query: string) => parseQuery(new Request(`http://localhost/api/v1/availability${query}`), availabilityQuerySchema)
  assert.equal(parse('').period, 14)
  for (const days of [14, 30, 90, 180, 365]) assert.equal(parse(`?period=${days}`).period, days)
  for (const bad of ['7', '0', '-14', '14.5', 'abc', '', '014', '1e2', '15']) {
    assert.throws(() => parse(`?period=${bad}`), (error) => error instanceof ProblemError && error.status === 400, bad)
  }
})

test('OpenAPI nennt den Abruf, den Parameter period und das Schema', () => {
  const doc = buildOpenApiDocument('Test') as unknown as {
    paths: Record<string, { get?: { parameters: Array<{ name: string; schema?: { enum?: unknown[]; default?: unknown } }> }; post?: unknown }>
    components: { schemas: Record<string, { properties: Record<string, unknown>; required: string[] }> }
  }
  const get = doc.paths['/availability']?.get
  assert.ok(get, '/availability fehlt')
  assert.equal(doc.paths['/availability'].post, undefined)
  const period = get.parameters.find((p) => p.name === 'period')
  assert.ok(period, 'Parameter period fehlt')
  assert.deepEqual(period.schema?.enum?.map(String), ['14', '30', '90', '180', '365'])
  assert.equal(String(period.schema?.default), '14')
  const schema = doc.components.schemas.Availability
  assert.ok(schema, 'Schema Availability fehlt')
  for (const name of ['periodDays', 'computedAt', 'groups']) assert.ok(schema.required.includes(name), name)
})
