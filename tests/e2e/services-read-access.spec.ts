import { expect, type APIRequestContext, type PlaywrightWorkerArgs } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'
import { createService, createServiceGroup } from '../utils/payload-helpers'

/**
 * Lesezugriff auf Dienste und Dienstgruppen (Issue #422). Ohne Anmeldung und ohne das Recht `services.read` liefert die
 * Schnittstelle nur Dienste, die auf der Statusseite stehen (aktiv: Beginn erreicht, Ende leer oder nicht überschritten),
 * und nur Gruppen mit mindestens einem solchen Dienst. Ein ungültiger API-Schlüssel gilt als keine Anmeldung.
 * Die Tests laufen als Admin (storageState aus `global-setup.ts`), legen eigene Daten an und räumen am Ende auf.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })
test.describe.configure({ mode: 'serial' })

const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

type Doc = { id: number; slug: string }
const listOf = async (client: APIRequestContext, path: string) =>
  ((await (await client.get(path)).json()) as { docs: Doc[] }).docs.map((doc) => doc.slug).sort()

test.describe('Lesezugriff auf Dienste', { tag: ['@api', '@system'] }, () => {
  const created = { users: [] as number[], services: [] as number[], groups: [] as number[] }
  const clients: APIRequestContext[] = []
  let admin: APIRequestContext
  let anonymous: APIRequestContext
  let wrongKey: APIRequestContext
  let withRight: APIRequestContext
  const data = {} as {
    open: string
    active: string
    future: string
    ended: string
    futureId: number
    groupOnlyFuture: string
    key: string
  }

  const newContext = async (playwright: PlaywrightWorkerArgs['playwright'], headers: Record<string, string> = {}) => {
    const client = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN, ...headers }, storageState: { cookies: [], origins: [] } }))
    clients.push(client)
    return client
  }

  test.beforeAll(async ({ playwright }) => {
    admin = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN }, storageState: ADMIN_STORAGE_STATE }))
    clients.push(admin)
    const id = unique()
    const open = await createServiceGroup({ name: `Zugriff offen ${id}`, slug: `zugriff-offen-${id}` })
    const onlyFuture = await createServiceGroup({ name: `Zugriff nur Zukunft ${id}`, slug: `zugriff-zukunft-${id}` })
    created.groups.push(open.id, onlyFuture.id)
    const active = await createService({ name: `Aktiv ${id}`, slug: `aktiv-${id}`, group: open.id, startsAt: '2020-01-01T00:00:00.000Z' })
    const endedSoon = await createService({ name: `Beendet ${id}`, slug: `beendet-${id}`, group: open.id, startsAt: '2020-01-01T00:00:00.000Z', endsAt: '2021-01-01T00:00:00.000Z' })
    const future = await createService({ name: `Zukunft ${id}`, slug: `zukunft-${id}`, group: open.id, startsAt: '2099-01-01T00:00:00.000Z' })
    const futureAlone = await createService({ name: `Zukunft allein ${id}`, slug: `zukunft-allein-${id}`, group: onlyFuture.id, startsAt: '2099-01-01T00:00:00.000Z' })
    created.services.push(active.id, endedSoon.id, future.id, futureAlone.id)
    Object.assign(data, {
      open: open.slug,
      active: active.slug,
      future: future.slug,
      ended: endedSoon.slug,
      futureId: future.id,
      groupOnlyFuture: onlyFuture.slug,
      key: `e2e-dienste-lesen-${id}`,
    })

    const user = await admin.post('/api/users', {
      data: { email: `dienste-lesen-${id}@example.com`, password: 'e2e-dienste-lesen-Passwort-1', roles: ['servicedesk'], enableAPIKey: true, apiKey: data.key },
    })
    expect(user.status(), await user.text()).toBe(201)
    created.users.push(((await user.json()) as { doc: { id: number } }).doc.id)

    anonymous = await newContext(playwright)
    wrongKey = await newContext(playwright, { Authorization: 'users API-Key ungueltig-e2e' })
    withRight = await newContext(playwright, { Authorization: `users API-Key ${data.key}` })
  })

  test.afterAll(async () => {
    for (const id of created.services) await admin.delete(`/api/services/${id}`).catch(() => undefined)
    for (const id of created.groups) await admin.delete(`/api/service-groups/${id}`).catch(() => undefined)
    for (const id of created.users) await admin.delete(`/api/users/${id}`).catch(() => undefined)
    await Promise.all(clients.map((client) => client.dispose()))
  })

  const inGroup = () => `/api/services?where[group.slug][equals]=${data.open}&limit=50&depth=0`

  test('ohne Anmeldung nur der aktive Dienst, nicht der vor Beginn und nicht der nach Ende', async () => {
    expect(await listOf(anonymous, inGroup())).toEqual([data.active])
  })

  test('ein Dienst vor Beginn ist weder per Suche noch per Kennung lesbar', async () => {
    expect(await listOf(anonymous, `/api/services?where[slug][equals]=${data.future}&depth=0`)).toEqual([])
    const byId = await anonymous.get(`/api/services/${data.futureId}?depth=0`)
    expect(byId.status()).toBeGreaterThanOrEqual(400)
    expect(await byId.text()).not.toContain(data.future)
  })

  test('ein ungültiger API-Schlüssel verhält sich wie keine Anmeldung', async () => {
    expect(await listOf(wrongKey, inGroup())).toEqual([data.active])
    expect(await listOf(wrongKey, `/api/services?where[slug][equals]=${data.future}&depth=0`)).toEqual([])
  })

  test('mit dem Recht services.read sind alle drei Dienste lesbar', async () => {
    expect(await listOf(withRight, inGroup())).toEqual([data.active, data.ended, data.future].sort())
    expect((await withRight.get(`/api/services/${data.futureId}?depth=0`)).status()).toBe(200)
  })

  test('Dienstgruppen: ohne Anmeldung nur Gruppen mit einem aktiven Dienst', async () => {
    const wanted = `where[slug][in]=${data.open},${data.groupOnlyFuture}&limit=10&depth=0`
    expect(await listOf(anonymous, `/api/service-groups?${wanted}`)).toEqual([data.open])
    expect(await listOf(wrongKey, `/api/service-groups?${wanted}`)).toEqual([data.open])
    expect(await listOf(withRight, `/api/service-groups?${wanted}`)).toEqual([data.open, data.groupOnlyFuture].sort())
  })

  test('die Statusseite und /api/v1 zeigen weiter nur den aktiven Dienst', async () => {
    const v1 = (await (await anonymous.get('/api/v1/services')).json()) as { data: Array<{ slug: string }> }
    const slugs = v1.data.map((service) => service.slug)
    expect(slugs).toContain(data.active)
    expect(slugs).not.toContain(data.future)
    expect(slugs).not.toContain(data.ended)
  })
})
