import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Incident, Service, ServiceGroup } from '@/payload-types'
import { filterServices, hasServiceFilter } from '@/delivery/api/v1/service-filter'
import { serializeIncident, serializeService } from '@/delivery/api/v1/serializers'
import { incidentListQuerySchema, maintenanceListQuerySchema, serviceFilterQuerySchema, serviceSchema } from '@/delivery/api/v1/schemas'
import { buildOpenApiDocument } from '@/delivery/api/v1/openapi'

// Kürzel in der öffentlichen Schnittstelle (Issue #421)
const gruppe = (id: number, slug: string, name: string) => ({ id, slug, name }) as unknown as ServiceGroup
const post = gruppe(1, 'post', 'Post und Kalender')
const netz = gruppe(2, 'netz', 'Netz')
const dienst = (id: number, slug: string, name: string, group: ServiceGroup, shortCode: string | null) =>
  ({ id, slug, name, group, shortCode, status: 'operational', updatedAt: '2026-12-29T10:00:00.000Z' }) as unknown as Service

const mail = dienst(1, 'e-mail-dienst', 'E-Mail Dienst', post, 'MAIL')
const kalender = dienst(2, 'kalender', 'Kalender', post, null)
const vpn = dienst(3, 'vpn', 'VPN', netz, 'VPN1')
const alle = [mail, kalender, vpn]
const slugs = (filter: Parameters<typeof filterServices>[1]) => filterServices(alle, filter).map((s) => s.slug)

test('filterServices: jede Angabe einzeln und zusammen', () => {
  assert.deepEqual(slugs({}), ['e-mail-dienst', 'kalender', 'vpn'])
  assert.deepEqual(slugs({ shortCode: 'MAIL' }), ['e-mail-dienst'])
  assert.deepEqual(slugs({ service: 'kalender' }), ['kalender'])
  assert.deepEqual(slugs({ name: 'E-Mail Dienst' }), ['e-mail-dienst'])
  assert.deepEqual(slugs({ name: 'e-mail-dienst' }), [])
  assert.deepEqual(slugs({ group: 'post' }), ['e-mail-dienst', 'kalender'])
  assert.deepEqual(slugs({ group: 'Post und Kalender' }), ['e-mail-dienst', 'kalender'])
  assert.deepEqual(slugs({ group: 'netz', shortCode: 'MAIL' }), [])
  assert.deepEqual(slugs({ name: '' }), [])
})

test('hasServiceFilter: auch ein leerer Wert ist eine Suche', () => {
  assert.equal(hasServiceFilter({}), false)
  assert.equal(hasServiceFilter({ name: '' }), true)
  assert.equal(hasServiceFilter({ shortCode: 'MAIL' }), true)
})

test('Abfrageparameter: shortCode nur im Format A–Z, 0–9', () => {
  for (const schema of [serviceFilterQuerySchema, incidentListQuerySchema, maintenanceListQuerySchema]) {
    assert.equal(schema.safeParse({ shortCode: 'MAIL' }).success, true)
    for (const bad of ['mail', 'MAI', 'MAILS', '']) assert.equal(schema.safeParse({ shortCode: bad }).success, false, bad)
  }
})

test('Serializer liefern das Kürzel oder null', () => {
  assert.equal(serializeService(mail, false).shortCode, 'MAIL')
  assert.equal(serializeService(kalender, false).shortCode, null)
  assert.doesNotThrow(() => serviceSchema.parse(serializeService(mail, false)))
  const incident = serializeIncident({ shortId: 'a', title: 't', status: 'investigating', affectedServices: [mail, kalender], updates: [] } as unknown as Incident)
  assert.deepEqual(incident.affectedServices.map((s) => s.shortCode), ['MAIL', null])
})

test('OpenAPI nennt die Suchangaben', () => {
  const doc = buildOpenApiDocument('Test') as unknown as { paths: Record<string, { get: { parameters: Array<{ name: string }> } }> }
  const names = (path: string) => doc.paths[path].get.parameters.map((p) => p.name)
  for (const path of ['/services', '/status']) {
    for (const name of ['shortCode', 'service', 'name', 'group']) assert.ok(names(path).includes(name), `${path} ${name}`)
  }
  for (const path of ['/incidents', '/maintenances']) assert.ok(names(path).includes('shortCode'), path)
})
