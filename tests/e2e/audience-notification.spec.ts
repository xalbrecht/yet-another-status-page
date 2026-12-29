import { expect, type APIRequestContext, type PlaywrightWorkerArgs } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'

/**
 * Empfängerwahl je Benachrichtigung (#441). Die Testumgebung hat keinen Mailserver: Gemessen wird die Empfängerzahl.
 */
// Payload nimmt das Cookie nur an, wenn die Anfrage einen Origin der erlaubten Adresse trägt
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-empfaenger-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

async function createId(request: APIRequestContext, path: string, data: Record<string, unknown>): Promise<number> {
  const response = await request.post(path, { data })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()).doc.id as number
}

const group = (request: APIRequestContext) => createId(request, '/api/subscriber-groups', { name: `Wahl ${unique()}` })

const subscriber = (request: APIRequestContext, data: Record<string, unknown> = {}) =>
  createId(request, '/api/subscribers', { type: 'email', email: `wahl-${unique()}@example.test`, active: true, verified: true, addressConfirmed: true, ...data })

const draft = (request: APIRequestContext, data: Record<string, unknown> = {}) =>
  createId(request, '/api/notifications', { title: `Wahl ${unique()}`, channel: 'email', status: 'draft', subject: 'x', emailBody: 'y', ...data })

const read = async (request: APIRequestContext, id: number) =>
  (await (await request.get(`/api/notifications/${id}?depth=0`)).json()) as {
    recipientCount: number
    audience?: string
    audienceGroups?: number[]
    audienceSubscribers?: number[]
    audienceHasIndividuals?: boolean
  }

const counted = async (request: APIRequestContext, id: number) => ((await (await request.get(`/api/subscribers/count?channel=email&notification=${id}`)).json()) as { count: number }).count

async function loginAsDesk(request: APIRequestContext, playwright: PlaywrightWorkerArgs['playwright']) {
  const email = `wahl-desk-${unique()}@example.com`
  const id = await createId(request, '/api/users', { email, password: PASSWORD, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })
  const client = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
  expect((await client.post('/api/users/login', { data: { email, password: PASSWORD } })).status()).toBe(200)
  return { client, id }
}

test.describe('Empfängerwahl je Benachrichtigung', { tag: ['@admin', '@abonnenten'] }, () => {
  test('ohne Angabe gilt „alle“ und die Zahl aller zustellbaren Abonnenten', async ({ request }) => {
    await subscriber(request)
    const id = await draft(request)
    const stored = await read(request, id)
    expect(stored.audience).toBe('all')
    const total = ((await (await request.get('/api/subscribers/count?channel=email')).json()) as { count: number }).count
    expect(await counted(request, id)).toBe(total)
    expect(stored.recipientCount).toBe(total)
  })

  test('eine Gruppe erreicht nur ihre zustellbaren Mitglieder, doppelt Gewählte zählen einmal', async ({ request }) => {
    const chosen = await group(request)
    const first = await subscriber(request, { groups: [chosen] })
    await subscriber(request, { groups: [chosen] })
    await subscriber(request, { groups: [chosen], addressConfirmed: false })
    await subscriber(request)

    const id = await draft(request, { audience: 'selected', audienceGroups: [chosen] })
    expect(await counted(request, id)).toBe(2)
    expect((await read(request, id)).recipientCount).toBe(2)

    const both = await draft(request, { audience: 'selected', audienceGroups: [chosen], audienceSubscribers: [first] })
    expect(await counted(request, both)).toBe(2)
  })

  test('leere Auswahl: Speichern 400, nach dem Löschen der Gruppe 0 Empfänger und kein Versand', async ({ request }) => {
    const empty = await request.post('/api/notifications', { data: { title: `Leer ${unique()}`, channel: 'email', status: 'draft', audience: 'selected' } })
    expect(empty.status()).toBe(400)

    const chosen = await group(request)
    await subscriber(request, { groups: [chosen] })
    const id = await draft(request, { audience: 'selected', audienceGroups: [chosen] })
    expect((await request.delete(`/api/subscriber-groups/${chosen}`)).status()).toBe(200)

    expect(await counted(request, id)).toBe(0)
    expect((await read(request, id)).recipientCount).toBe(0)
    const sent = await request.post('/api/notifications/send-from-collection', { data: { notificationId: id } })
    expect(sent.status()).toBe(400)
  })

  test('eine geänderte, nicht gespeicherte Empfängerwahl sperrt das Senden', async ({ page, request }) => {
    const id = await draft(request)
    await page.goto(`/admin/collections/notifications/${id}`, { waitUntil: 'networkidle', timeout: 180000 })
    const send = page.locator('.send-notification-button__button')
    await expect(send).toBeEnabled()

    await page.locator('#field-audience .rs__control').click()
    await page.locator('.rs__option', { hasText: /Selected groups and subscribers|Ausgewählte Gruppen/ }).click()
    await expect(page.locator('#field-audienceGroups')).toBeVisible()
    await expect(send).toBeDisabled()
    await expect(page.getByText(/Save the changed recipients before sending|vor dem Senden speichern/)).toBeVisible()
  })

  test('der ServiceDesk sieht keine Einzelabonnenten, zählt sie mit und behält sie beim Speichern', async ({ request, playwright }) => {
    const single = await subscriber(request)
    const id = await draft(request, { audience: 'selected', audienceSubscribers: [single] })
    const desk = await loginAsDesk(request, playwright)
    try {
      const seen = await read(desk.client, id)
      expect(seen.audienceSubscribers).toBeUndefined()
      expect(seen.audienceHasIndividuals).toBe(true)
      expect(seen.recipientCount).toBe(1)
      expect(await counted(desk.client, id)).toBe(1)

      const patched = await desk.client.patch(`/api/notifications/${id}`, { data: { subject: 'neu', audienceSubscribers: [] } })
      expect(patched.status(), await patched.text()).toBe(200)
      expect((await read(request, id)).audienceSubscribers).toEqual([single])
    } finally {
      await desk.client.dispose()
      await request.delete(`/api/users/${desk.id}`)
    }
  })
})
