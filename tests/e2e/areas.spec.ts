import { expect, type APIRequestContext, type Browser, type PlaywrightWorkerArgs } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'
import { createArea } from '../utils/areas'
import { createService, createServiceGroup } from '../utils/payload-helpers'

/**
 * Bereiche (Issue #328, Stufe 4a von #314). Ein Bereich ist ein benannter Satz von Dienstgruppen, Benutzer bekommen je Rolle
 * Bereiche. Die Tests laufen als Admin (storageState aus `global-setup.ts`), legen eigene Gruppen, Bereiche und Benutzer an
 * und räumen am Ende auf.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })
test.describe.configure({ mode: 'serial' })

const PASSWORD = 'e2e-bereiche-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
const denied = (response: { status(): number }) => {
  expect(response.status()).toBeGreaterThanOrEqual(400)
  expect(response.status()).toBeLessThan(500)
}

async function createUser(request: APIRequestContext, data: Record<string, unknown>) {
  const email = `bereich-${unique()}@example.com`
  const response = await request.post('/api/users', { data: { email, password: PASSWORD, ...data } })
  expect(response.status(), await response.text()).toBe(201)
  return { ...((await response.json()).doc as { id: number }), email }
}

async function loginAs(playwright: PlaywrightWorkerArgs['playwright'], email: string) {
  const client = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
  const response = await client.post('/api/users/login', { data: { email, password: PASSWORD } })
  expect(response.status()).toBe(200)
  return client
}

const incidentBody = (title: string, services: number[]) => ({
  title,
  impact: 'partial',
  affectedServices: services,
  updates: [{ status: 'investigating', message: 'Text' }],
})

const idsOf = async (client: APIRequestContext) =>
  ((await (await client.get('/api/incidents?limit=200&depth=0')).json()) as { docs: Array<{ id: number }> }).docs.map((doc) => doc.id)

test.describe('Bereiche', () => {
  const clients: APIRequestContext[] = []
  const users: number[] = []
  const areas: string[] = []
  let admin: APIRequestContext
  const data = {} as { groupA: number; groupB: number; groupC: number; svcA: number; svcB: number; svcC: number; incA: number; incB: number; incC: number }

  test.beforeAll(async ({ playwright }) => {
    admin = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN }, storageState: ADMIN_STORAGE_STATE }))
    clients.push(admin)
    const id = unique()
    const startsAt = new Date(Date.now() - 5 * 86400000).toISOString()
    const groups = await Promise.all(['A', 'B', 'C'].map((name) => createServiceGroup({ name: `Bereich ${name} ${id}`, icon: 'Server' })))
    const services = await Promise.all(groups.map((group, index) => createService({ name: `Bereich D${index} ${id}`, group: group.id, startsAt })))
    Object.assign(data, { groupA: groups[0].id, groupB: groups[1].id, groupC: groups[2].id, svcA: services[0].id, svcB: services[1].id, svcC: services[2].id })
    const inc = async (title: string, service: number) => {
      const response = await admin.post('/api/incidents', { data: incidentBody(`${title} ${id}`, [service]) })
      expect(response.status(), await response.text()).toBe(201)
      return (await response.json()).doc.id as number
    }
    data.incA = await inc('Bereich A', data.svcA)
    data.incB = await inc('Bereich B', data.svcB)
    data.incC = await inc('Bereich C', data.svcC)
  })

  test.afterAll(async () => {
    for (const userId of users) await admin.delete(`/api/users/${userId}`)
    for (const area of areas) await admin.delete(`/api/areas/${area}`)
    for (const client of clients) await client.dispose()
  })

  const makeArea = async (groups: number[]) => {
    const area = await createArea(admin, groups)
    areas.push(area)
    return area
  }
  const makeDesk = async (playwright: PlaywrightWorkerArgs['playwright'], areaIds: string[]) => {
    const user = await createUser(admin, { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: areaIds }] })
    users.push(user.id)
    const client = await loginAs(playwright, user.email)
    clients.push(client)
    return { user, client }
  }

  test('ServiceDesk mit einem Bereich sieht nur Meldungen mit einem Dienst der Gruppen des Bereichs', { tag: ['@admin', '@stoerungen'] }, async ({ playwright }) => {
    const area = await makeArea([data.groupA])
    const { client } = await makeDesk(playwright, [area])
    const ids = await idsOf(client)
    expect(ids).toContain(data.incA)
    expect(ids).not.toContain(data.incB)
    denied(await client.get(`/api/incidents/${data.incB}`))
  })

  test('Ein Bereich mit mehreren Gruppen und mehrere Bereiche vereinigen sich', { tag: ['@admin', '@stoerungen'] }, async ({ playwright }) => {
    const ab = await makeArea([data.groupA, data.groupB])
    const c = await makeArea([data.groupC])
    const { client } = await makeDesk(playwright, [ab, c])
    const ids = await idsOf(client)
    for (const id of [data.incA, data.incB, data.incC]) expect(ids).toContain(id)
  })

  test('Einen Bereich erweitern und verkleinern wirkt sofort auf alle, die ihn tragen', { tag: ['@admin', '@stoerungen'] }, async ({ playwright }) => {
    const area = await makeArea([data.groupA])
    const { client } = await makeDesk(playwright, [area])
    expect(await idsOf(client)).not.toContain(data.incB)
    expect((await admin.patch(`/api/areas/${area}`, { data: { groups: [data.groupA, data.groupB] } })).status()).toBe(200)
    expect(await idsOf(client)).toContain(data.incB)
    expect((await admin.patch(`/api/areas/${area}`, { data: { groups: [data.groupB] } })).status()).toBe(200)
    const ids = await idsOf(client)
    expect(ids).toContain(data.incB)
    expect(ids).not.toContain(data.incA)
  })

  test('„Gesamt“ sieht alles, auch eine neue Gruppe, ein Bereich ohne sie nicht', { tag: ['@admin', '@stoerungen'] }, async ({ playwright }) => {
    const all = await makeDesk(playwright, ['all'])
    const area = await makeDesk(playwright, [await makeArea([data.groupA])])
    const fresh = await createServiceGroup({ name: `Bereich neu ${unique()}`, icon: 'Server' })
    const service = await createService({ name: `Bereich neu D ${unique()}`, group: fresh.id, startsAt: new Date(Date.now() - 5 * 86400000).toISOString() })
    const created = await admin.post('/api/incidents', { data: incidentBody(`Bereich neu ${unique()}`, [service.id]) })
    expect(created.status(), await created.text()).toBe(201)
    const incident = (await created.json()).doc.id as number
    expect(await idsOf(all.client)).toContain(incident)
    expect(await idsOf(area.client)).not.toContain(incident)
  })

  test('Ein Bereich lässt sich nur löschen, wenn ihn niemand trägt', { tag: ['@admin', '@system'] }, async ({ playwright }) => {
    const area = await makeArea([data.groupA])
    const { user } = await makeDesk(playwright, [area])
    const refused = await admin.delete(`/api/areas/${area}`)
    denied(refused)
    expect(await refused.text()).toMatch(/assigned|zugewiesen/i)
    expect((await admin.patch(`/api/users/${user.id}`, { data: { assignments: [] } })).status()).toBe(200)
    expect((await admin.delete(`/api/areas/${area}`)).status()).toBe(200)
  })

  test('Eine neue Zuweisung ohne Bereiche erbt keinen liegen gebliebenen Verweis (auch nicht „Gesamt“)', { tag: ['@admin', '@system'] }, async ({ playwright }) => {
    const { user, client } = await makeDesk(playwright, ['all'])
    expect((await admin.patch(`/api/users/${user.id}`, { data: { assignments: [] } })).status()).toBe(200)
    // Neue Zuweisung in derselben Zeile, aber ohne das Feld `areas`: Sie muss leer bleiben, nicht „Gesamt“ vom alten Stand tragen
    const again = await admin.patch(`/api/users/${user.id}`, { data: { assignments: [{ role: 'servicedesk' }] } })
    expect(again.status(), await again.text()).toBe(200)
    const stored = (await (await admin.get(`/api/users/${user.id}?depth=0`)).json()) as { assignments: { areas?: string[] | null }[] }
    expect(stored.assignments).toHaveLength(1)
    expect(stored.assignments[0].areas ?? []).toEqual([])
    denied(await client.get('/api/incidents?limit=200&depth=0'))
  })

  test('„Gesamt“ lässt sich nicht ändern, löschen oder neu anlegen', { tag: ['@admin', '@system'] }, async () => {
    denied(await admin.patch('/api/areas/all', { data: { name: 'Anders' } }))
    denied(await admin.delete('/api/areas/all'))
    denied(await admin.post('/api/areas', { data: { id: 'all', name: 'Zweites Gesamt', groups: [data.groupA] } }))
    const stored = (await (await admin.get('/api/areas/all?depth=0')).json()) as { id: string; name: string }
    expect(stored).toMatchObject({ id: 'all', name: 'Gesamt' })
  })

  test('Ein Bereich ohne Dienstgruppe oder mit falscher Kennung wird abgelehnt', { tag: ['@admin', '@system'] }, async () => {
    denied(await admin.post('/api/areas', { data: { id: `e2e-${unique()}`, name: 'Leer', groups: [] } }))
    denied(await admin.post('/api/areas', { data: { id: 'Gross Klein', name: 'Falsch', groups: [data.groupA] } }))
  })

  test('Nur der Admin ändert Bereiche, ServiceDesk liest sie', { tag: ['@admin', '@system'] }, async ({ playwright }) => {
    const area = await makeArea([data.groupA])
    const { client } = await makeDesk(playwright, [area])
    expect((await client.get(`/api/areas/${area}?depth=0`)).status()).toBe(200)
    denied(await client.post('/api/areas', { data: { id: `e2e-${unique()}`, name: 'X', groups: [data.groupA] } }))
    denied(await client.patch(`/api/areas/${area}`, { data: { groups: [data.groupA, data.groupB] } }))
    denied(await client.delete(`/api/areas/${area}`))
  })

  test('Zuweisung: Bereiche stehen als Kennungen am Benutzer, ein Benutzer ohne Bereich sieht nichts', { tag: ['@admin', '@system'] }, async ({ playwright }) => {
    const area = await makeArea([data.groupA])
    const { user } = await makeDesk(playwright, [area])
    const stored = (await (await admin.get(`/api/users/${user.id}?depth=0`)).json()) as { assignments: { role: string; areas: string[] }[] }
    expect(stored.assignments).toMatchObject([{ role: 'servicedesk', areas: [area] }])
    const none = await makeDesk(playwright, [])
    denied(await none.client.get('/api/incidents?limit=200&depth=0'))
  })

  test('Der Menüpunkt „Bereiche“ und die Seite sind nur für den Admin erreichbar', { tag: ['@admin', '@system'] }, async ({ browser }: { browser: Browser }) => {
    const user = await createUser(admin, { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })
    users.push(user.id)
    const context = await browser.newContext({ baseURL: ORIGIN })
    try {
      const login = await context.request.post('/api/users/login', { data: { email: user.email, password: PASSWORD }, headers: { Origin: ORIGIN } })
      expect(login.status()).toBe(200)
      const page = await context.newPage()
      for (const path of ['/admin/collections/areas', '/admin/collections/areas/create', '/admin/collections/areas/all']) {
        await page.goto(path, { waitUntil: 'load', timeout: 120000 })
        await expect(page.getByRole('heading', { level: 1 }).first(), path).toHaveText(/Nothing found|Nichts gefunden|Not found/i, { timeout: 60000 })
      }
    } finally {
      await context.close()
    }
  })
})
