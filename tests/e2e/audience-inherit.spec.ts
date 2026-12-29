import { expect, type APIRequestContext } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { maintenanceIsStoredAs } from '../utils/payload-helpers'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'

/**
 * Empfängerwahl an Störungen und Wartungen (#442): Die Benachrichtigungsentwürfe übernehmen sie, Besucher sehen sie nicht.
 */
// Payload nimmt das Cookie nur an, wenn die Anfrage einen Origin der erlaubten Adresse trägt
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-vererbung-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
const update = (message: string, status = 'investigating') => ({ status, message, createdAt: new Date().toISOString() })

type Draft = { id: number; status: string; audience?: string; audienceGroups?: number[]; audienceSubscribers?: number[]; recipientCount: number }

async function create(request: APIRequestContext, path: string, data: Record<string, unknown>) {
  const response = await request.post(path, { data })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()).doc as { id: number; shortId?: string }
}

async function patch(request: APIRequestContext, path: string, data: Record<string, unknown>) {
  const response = await request.patch(path, { data })
  expect(response.status(), await response.text()).toBe(200)
}

const group = async (request: APIRequestContext) => (await create(request, '/api/subscriber-groups', { name: `Erbe ${unique()}` })).id

const subscriber = async (request: APIRequestContext, data: Record<string, unknown> = {}) =>
  (await create(request, '/api/subscribers', { type: 'email', email: `erbe-${unique()}@example.test`, active: true, verified: true, addressConfirmed: true, ...data })).id

/** Entwürfe zu einer Störung oder Wartung, ältester zuerst. */
async function drafts(request: APIRequestContext, relation: 'relatedIncident' | 'relatedMaintenance', id: number): Promise<Draft[]> {
  const response = await request.get(`/api/notifications?where[${relation}][equals]=${id}&sort=createdAt&depth=0&limit=20`)
  return (await response.json()).docs as Draft[]
}

const selectedGroup = (id: number) => ({ audience: 'selected', audienceGroups: [id] })

test.describe('Empfängerwahl an Störungen und Wartungen', { tag: ['@api', '@stoerungen', '@wartungen', '@abonnenten'] }, () => {
  test('Entwürfe einer Störung übernehmen die Auswahl, spätere Änderungen gelten nur für neue', async ({ request }) => {
    const chosen = await group(request)
    const first = update('Erste')
    const incident = await create(request, '/api/incidents', { title: `Erbe ${unique()}`, impact: 'partial', updates: [first], ...selectedGroup(chosen) })
    await patch(request, `/api/incidents/${incident.id}`, { updates: [first, update('Zweite', 'identified')] })

    const before = await drafts(request, 'relatedIncident', incident.id)
    expect(before).toHaveLength(2)
    for (const draft of before) expect(draft).toMatchObject(selectedGroup(chosen))

    await patch(request, `/api/incidents/${incident.id}`, { audience: 'all' })
    await patch(request, `/api/incidents/${incident.id}`, { updates: [first, update('Zweite', 'identified'), update('Dritte', 'monitoring')] })
    const after = await drafts(request, 'relatedIncident', incident.id)
    expect(after.map((draft) => draft.audience)).toEqual(['selected', 'selected', 'all'])
  })

  test('Entwürfe einer Wartung übernehmen die Auswahl beim Anlegen und bei einer Aktualisierung', async ({ request }) => {
    const chosen = await group(request)
    const maintenance = await create(request, '/api/maintenances', {
      title: `Erbe ${unique()}`, maintenanceKind: 'sla', scheduledStartAt: new Date(Date.now() + 86_400_000).toISOString(), ...selectedGroup(chosen),
    })
    await patch(request, `/api/maintenances/${maintenance.id}`, { updates: [update('Verschoben', 'upcoming')] })

    const created = await drafts(request, 'relatedMaintenance', maintenance.id)
    expect(created).toHaveLength(2)
    for (const draft of created) expect(draft).toMatchObject(selectedGroup(chosen))
  })

  test('ohne Recht auf Abonnenten: Der Entwurf enthält trotzdem die einzeln Gewählten', async ({ request, playwright }) => {
    const single = await subscriber(request)
    const first = update('Erste')
    const incident = await create(request, '/api/incidents', {
      title: `Erbe ${unique()}`, impact: 'partial', updates: [first], audience: 'selected', audienceSubscribers: [single],
    })

    const email = `erbe-desk-${unique()}@example.com`
    const user = await create(request, '/api/users', { email, password: PASSWORD, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })
    const desk = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
    try {
      expect((await desk.post('/api/users/login', { data: { email, password: PASSWORD } })).status()).toBe(200)
      await patch(desk, `/api/incidents/${incident.id}`, { updates: [first, update('Zweite', 'identified')] })
    } finally {
      await desk.dispose()
      await request.delete(`/api/users/${user.id}`)
    }

    const stored = await drafts(request, 'relatedIncident', incident.id)
    expect(stored).toHaveLength(2)
    expect(stored[1].audienceSubscribers).toEqual([single])
  })

  test('gelöschte Gruppe: Die Wartung beginnt trotzdem, der Entwurf bleibt mit 0 Empfängern', async ({ request }) => {
    const chosen = await group(request)
    await subscriber(request, { groups: [chosen] })
    const maintenance = await create(request, '/api/maintenances', {
      title: `Erbe ${unique()}`, maintenanceKind: 'sla', createNotificationDraft: true,
      scheduledStartAt: new Date(Date.now() + 8_000).toISOString(), ...selectedGroup(chosen),
    })
    expect((await request.delete(`/api/subscriber-groups/${chosen}`)).status()).toBe(200)

    await expect
      .poll(async () => {
        await request.post('/api/maintenances/process-due')
        return maintenanceIsStoredAs(maintenance.id, 'in_progress')
      }, { timeout: 40_000, intervals: [2_000] })
      .toBe(true)

    // Der erste Entwurf stammt vom Anlegen, der zweite von der Umstellung
    await expect.poll(async () => (await drafts(request, 'relatedMaintenance', maintenance.id)).length).toBe(2)
    for (const draft of await drafts(request, 'relatedMaintenance', maintenance.id)) {
      expect(draft).toMatchObject({ status: 'draft', audience: 'selected', recipientCount: 0 })
    }
  })

  test('die öffentlichen Seiten liefern die Auswahl nicht aus', async ({ request }) => {
    const chosen = await group(request)
    const incident = await create(request, '/api/incidents', { title: `Erbe ${unique()}`, impact: 'partial', updates: [update('Erste')], ...selectedGroup(chosen) })
    const maintenance = await create(request, '/api/maintenances', {
      title: `Erbe ${unique()}`, maintenanceKind: 'sla', scheduledStartAt: new Date(Date.now() + 86_400_000).toISOString(), ...selectedGroup(chosen),
    })

    for (const path of ['/', `/i/${incident.shortId}`, `/m/${maintenance.shortId}`, '/api/v1/status', '/api/v1/incidents', '/api/v1/maintenances', '/feed.atom']) {
      const response = await request.get(path)
      expect(response.status(), path).toBe(200)
      expect(await response.text(), path).not.toContain('audienceGroups')
    }
  })
})
