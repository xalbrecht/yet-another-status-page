import { expect, type APIRequestContext } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { createService, createServiceGroup } from '../utils/payload-helpers'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'

/**
 * Empfängerwahl in Vorlagen und in den Routen der geführten Seiten (#443).
 */
// Payload nimmt das Cookie nur an, wenn die Anfrage einen Origin der erlaubten Adresse trägt
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-vorlagenwahl-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

type Draft = { audience?: string; audienceGroups?: number[]; audienceSubscribers?: number[] }

async function create(request: APIRequestContext, path: string, data: Record<string, unknown>) {
  const response = await request.post(path, { data })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()).doc as { id: number }
}

const group = async (request: APIRequestContext) => (await create(request, '/api/subscriber-groups', { name: `Vorwahl ${unique()}` })).id

const subscriber = async (request: APIRequestContext) =>
  (await create(request, '/api/subscribers', { type: 'email', email: `vorwahl-${unique()}@example.test`, active: false })).id

const template = async (request: APIRequestContext, kind: 'incident' | 'maintenance', audience: Record<string, unknown>) =>
  (await create(request, '/api/message-templates', {
    name: `Vorwahl ${unique()}`, kind, status: kind === 'incident' ? 'investigating' : 'upcoming', title: 'Titel', body: 'Text', ...audience,
  })).id

async function service() {
  const id = unique()
  const serviceGroup = await createServiceGroup({ name: `Vorwahl Gruppe ${id}`, icon: 'Server' })
  return (await createService({ name: `Vorwahl Dienst ${id}`, group: serviceGroup.id })).id
}

const incidentBody = (serviceId: number, extra: Record<string, unknown>) => ({ title: `Vorwahl ${unique()}`, message: 'Text', impact: 'partial', serviceIds: [serviceId], ...extra })
const maintenanceBody = (serviceId: number, extra: Record<string, unknown>) => ({
  title: `Vorwahl ${unique()}`, message: 'Text', maintenanceKind: 'sla', start: new Date(Date.now() + 86_400_000).toISOString(), serviceIds: [serviceId], ...extra,
})

/** Meldung samt erstem Entwurf, als Admin gelesen. */
async function stored(request: APIRequestContext, collection: 'incidents' | 'maintenances', id: number) {
  const relation = collection === 'incidents' ? 'relatedIncident' : 'relatedMaintenance'
  const doc = (await (await request.get(`/api/${collection}/${id}?depth=0`)).json()) as Draft
  let draft: Draft | undefined
  await expect
    .poll(async () => {
      draft = (await (await request.get(`/api/notifications?where[${relation}][equals]=${id}&depth=0&limit=1`)).json()).docs?.[0]
      return Boolean(draft)
    }, { timeout: 20_000 })
    .toBe(true)
  return { doc, draft: draft! }
}

test.describe('Empfängerwahl aus Vorlagen', { tag: ['@api', '@vorlagen', '@stoerungen', '@wartungen', '@abonnenten'] }, () => {
  test('ohne Recht auf Abonnenten: Die Einzelnen der Vorlage kommen mit, eigene nicht', async ({ request, playwright }) => {
    const fromTemplate = await subscriber(request)
    const own = await subscriber(request)
    const chosen = await group(request)
    const incidentTemplate = await template(request, 'incident', { audience: 'selected', audienceSubscribers: [fromTemplate] })
    const maintenanceTemplate = await template(request, 'maintenance', { audience: 'selected', audienceSubscribers: [fromTemplate] })
    const serviceId = await service()

    const email = `vorwahl-desk-${unique()}@example.com`
    const user = await create(request, '/api/users', { email, password: PASSWORD, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })
    const desk = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
    const created: Array<['incidents' | 'maintenances', number]> = []
    try {
      expect((await desk.post('/api/users/login', { data: { email, password: PASSWORD } })).status()).toBe(200)
      const incident = await desk.post('/api/incidents/from-template', {
        data: incidentBody(serviceId, { audience: 'selected', audienceGroups: [], audienceSubscribers: [own], templateId: incidentTemplate }),
      })
      expect(incident.status(), await incident.text()).toBe(201)
      created.push(['incidents', (await incident.json()).id])
      const maintenance = await desk.post('/api/maintenances/from-template', {
        data: maintenanceBody(serviceId, { audience: 'selected', audienceGroups: [chosen], templateId: maintenanceTemplate }),
      })
      expect(maintenance.status(), await maintenance.text()).toBe(201)
      created.push(['maintenances', (await maintenance.json()).id])
    } finally {
      await desk.dispose()
      await request.delete(`/api/users/${user.id}`)
    }

    for (const [collection, id] of created) {
      const { doc, draft } = await stored(request, collection, id)
      for (const found of [doc, draft]) expect(found).toMatchObject({ audience: 'selected', audienceSubscribers: [fromTemplate] })
    }
  })

  test('mit Recht auf Abonnenten: Abgewählte Einzelne der Vorlage kommen nicht zurück', async ({ request }) => {
    const single = await subscriber(request)
    const chosen = await group(request)
    const templateId = await template(request, 'incident', { audience: 'selected', audienceSubscribers: [single] })
    const response = await request.post('/api/incidents/from-template', {
      data: incidentBody(await service(), { audience: 'selected', audienceGroups: [chosen], audienceSubscribers: [], templateId }),
    })
    expect(response.status(), await response.text()).toBe(201)
    const { doc } = await stored(request, 'incidents', (await response.json()).id)
    expect(doc).toMatchObject({ audience: 'selected', audienceGroups: [chosen], audienceSubscribers: [] })
  })

  test('leere Auswahl und unbekannte Gruppe werden mit 400 abgelehnt', async ({ request }) => {
    const serviceId = await service()
    const templateId = await template(request, 'incident', {})
    for (const extra of [{ audience: 'selected', templateId }, { audience: 'selected', audienceGroups: [2_000_000_000] }]) {
      const response = await request.post('/api/incidents/from-template', { data: incidentBody(serviceId, extra) })
      expect(response.status(), await response.text()).toBe(400)
      expect((await response.json()).fields).toEqual(['audienceGroups'])
    }
  })

  test('eine Vorlage mit leerer Auswahl lässt sich nicht speichern', async ({ request }) => {
    const response = await request.post('/api/message-templates', {
      data: { name: `Vorwahl ${unique()}`, kind: 'incident', status: 'investigating', title: 'T', body: 'B', audience: 'selected' },
    })
    expect(response.status()).toBe(400)
  })

  test('ohne Recht auf Abonnenten: Duplizieren behält die einzeln Gewählten', async ({ request, playwright }) => {
    const single = await subscriber(request)
    const chosen = await group(request)
    const originals = [
      await template(request, 'incident', { audience: 'selected', audienceSubscribers: [single] }),
      await template(request, 'incident', { audience: 'selected', audienceGroups: [chosen], audienceSubscribers: [single] }),
    ]
    const email = `vorwahl-dup-${unique()}@example.com`
    const user = await create(request, '/api/users', { email, password: PASSWORD, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })
    const desk = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
    const incident = await create(request, '/api/incidents', { title: `Vorwahl ${unique()}`, impact: 'partial', audience: 'selected', audienceSubscribers: [single], updates: [{ status: 'investigating', message: 'Text', createdAt: new Date().toISOString() }] })
    const notification = await create(request, '/api/notifications', { title: `Vorwahl ${unique()}`, channel: 'email', subject: 'S', emailBody: 'B', audience: 'selected', audienceSubscribers: [single] })
    const maintenance = await create(request, '/api/maintenances', { title: `Vorwahl ${unique()}`, maintenanceKind: 'sla', status: 'upcoming', scheduledStartAt: new Date(Date.now() + 86_400_000).toISOString(), scheduledEndAt: new Date(Date.now() + 90_000_000).toISOString(), affectedServices: [await service()], audience: 'selected', audienceSubscribers: [single] })
    const copies: Array<[string, number]> = []
    try {
      expect((await desk.post('/api/users/login', { data: { email, password: PASSWORD } })).status()).toBe(200)
      const sources: Array<[string, number]> = [...originals.map((id): [string, number] => ['message-templates', id]), ['incidents', incident.id], ['maintenances', maintenance.id], ['notifications', notification.id]]
      for (const [collection, id] of sources) {
        const response = await desk.post(`/api/${collection}/${id}/duplicate`, { data: collection === 'message-templates' ? { name: `Kopie ${unique()}` } : {} })
        expect(response.status(), await response.text()).toBe(200)
        copies.push([collection, (await response.json()).doc.id])
      }
    } finally {
      await desk.dispose()
      await request.delete(`/api/users/${user.id}`)
    }
    for (const [collection, id] of copies) {
      expect(await (await request.get(`/api/${collection}/${id}?depth=0`)).json(), collection).toMatchObject({ audience: 'selected', audienceSubscribers: [single] })
    }
  })

  test('ohne Recht auf Abonnenten: Ist die Vorlage gelöscht, lehnt die Route ab statt Einzelne wegzulassen', async ({ request, playwright }) => {
    const single = await subscriber(request)
    const chosen = await group(request)
    const templateId = await template(request, 'incident', { audience: 'selected', audienceSubscribers: [single] })
    expect((await request.delete(`/api/message-templates/${templateId}`)).status()).toBe(200)
    const serviceId = await service()

    const email = `vorwahl-weg-${unique()}@example.com`
    const user = await create(request, '/api/users', { email, password: PASSWORD, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })
    const desk = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
    try {
      expect((await desk.post('/api/users/login', { data: { email, password: PASSWORD } })).status()).toBe(200)
      const response = await desk.post('/api/incidents/from-template', { data: incidentBody(serviceId, { audience: 'selected', audienceGroups: [chosen], templateId }) })
      expect(response.status(), await response.text()).toBe(400)
      expect((await response.json()).fields).toEqual(['templateId'])
    } finally {
      await desk.dispose()
      await request.delete(`/api/users/${user.id}`)
    }
  })
})
