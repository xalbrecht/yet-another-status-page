import { expect, type APIRequestContext, type PlaywrightWorkerArgs } from '@playwright/test'
import pg from 'pg'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { createArea } from '../utils/areas'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'

/**
 * Kürzel am Dienst (Issue #421): Vergeben, Sperren, Freigeben und Rechte über die eigenen Routen.
 * Die Tests laufen als Admin und legen eigene Gruppen, Dienste und Benutzer an.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })
test.describe.configure({ mode: 'serial' })

const PASSWORD = 'e2e-kuerzel-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
// Zufällig, damit Wiederholungen nicht an alten Sperren scheitern
const newCode = () => Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0').toUpperCase()

async function createGroup(request: APIRequestContext): Promise<number> {
  const name = `Kürzel-Gruppe ${unique()}`
  const response = await request.post('/api/service-groups', { data: { name, slug: `kg-${unique()}` } })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()).doc.id
}

async function createService(request: APIRequestContext, group: number, extra: Record<string, unknown> = {}): Promise<number> {
  const id = unique()
  const response = await request.post('/api/services', { data: { name: `Kürzel-Dienst ${id}`, slug: `kd-${id}`, status: 'operational', group, ...extra } })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()).doc.id
}

const assign = (request: APIRequestContext, serviceId: number, code: string | null) => request.post('/api/short-codes/assign', { data: { serviceId, code } })
const release = (request: APIRequestContext, code: string, confirmation = code) => request.post('/api/short-codes/release', { data: { code, confirmation } })

type Entry = { code: string; action: string; serviceId: number; userName: string }
async function history(request: APIRequestContext, query: string): Promise<Entry[]> {
  const response = await request.get(`/api/short-codes/history?${query}`)
  expect(response.status(), await response.text()).toBe(200)
  return (await response.json()).entries
}

const storedCode = async (request: APIRequestContext, id: number) => (await (await request.get(`/api/services/${id}?depth=0`)).json()).shortCode ?? null

async function loginAs(playwright: PlaywrightWorkerArgs['playwright'], email: string) {
  const client = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
  const response = await client.post('/api/users/login', { data: { email, password: PASSWORD } })
  expect(response.status()).toBe(200)
  return client
}

test('vergeben, prüfen, doppelt ablehnen und protokollieren', { tag: ['@dienste', '@api'] }, async ({ request }) => {
  const group = await createGroup(request)
  const first = await createService(request, group)
  const second = await createService(request, group)
  const code = newCode()

  expect((await assign(request, first, code)).status()).toBe(200)
  expect(await storedCode(request, first)).toBe(code)
  for (const bad of ['abcd', 'AB1', 'ABCDE', 'AB-1']) expect((await assign(request, first, bad)).status(), bad).toBe(400)
  expect((await assign(request, second, code)).status()).toBe(409)
  expect((await assign(request, 999999999, newCode())).status()).toBe(404)

  // Dasselbe noch einmal speichern schreibt keine Zeile
  expect((await assign(request, first, code)).status()).toBe(200)
  expect((await history(request, `service=${first}`)).map((e) => e.action)).toEqual(['assigned'])
})

test('ein ersetztes oder geleertes Kürzel bleibt für andere gesperrt, derselbe Dienst bekommt es zurück', { tag: ['@dienste', '@api'] }, async ({ request }) => {
  const group = await createGroup(request)
  const first = await createService(request, group)
  const second = await createService(request, group)
  const [a, b] = [newCode(), newCode()]

  expect((await assign(request, first, a)).status()).toBe(200)
  expect((await assign(request, first, b)).status()).toBe(200)
  expect((await assign(request, second, a)).status()).toBe(409)
  expect((await assign(request, first, a)).status()).toBe(200)
  expect((await assign(request, first, null)).status()).toBe(200)
  expect(await storedCode(request, first)).toBe(null)
  expect((await assign(request, second, a)).status()).toBe(409)
  expect((await assign(request, second, b)).status()).toBe(409)
})

test('nach dem Löschen bleibt das Kürzel gesperrt, die Freigabe durch den Admin öffnet es', { tag: ['@dienste', '@api'] }, async ({ request }) => {
  const group = await createGroup(request)
  const ended = await createService(request, group, { startsAt: '2020-01-01T00:00:00.000Z', endsAt: '2020-02-01T00:00:00.000Z' })
  const other = await createService(request, group)
  const code = newCode()
  expect((await assign(request, ended, code)).status()).toBe(200)

  // Solange ein Dienst das Kürzel trägt, auch ein beendeter, gibt es keine Freigabe
  expect((await release(request, code)).status()).toBe(409)
  expect((await request.delete(`/api/services/${ended}`)).status()).toBe(200)
  expect((await assign(request, other, code)).status()).toBe(409)
  expect((await release(request, code, 'XXXX')).status()).toBe(400)
  expect((await release(request, newCode())).status()).toBe(404)
  expect((await release(request, code)).status()).toBe(200)
  expect((await release(request, code)).status()).toBe(409)
  expect((await assign(request, other, code)).status()).toBe(200)

  expect((await history(request, `code=${code}`)).map((e) => [e.action, e.serviceId ?? null])).toEqual([
    ['assigned', other],
    ['released', null],
    ['removed', ended],
    ['assigned', ended],
  ])
})

test('Payload-REST, GraphQL und Duplizieren setzen kein Kürzel, das Protokoll ist unveränderlich', { tag: ['@dienste', '@api'] }, async ({ request }) => {
  const group = await createGroup(request)
  const code = newCode()
  const service = await createService(request, group, { shortCode: code })
  expect(await storedCode(request, service)).toBe(null)
  await request.patch(`/api/services/${service}`, { data: { shortCode: code } })
  expect(await storedCode(request, service)).toBe(null)
  await request.post('/api/graphql', { data: { query: `mutation { updateService(id: ${service}, data: { shortCode: "${code}" }) { id } }` } })
  expect(await storedCode(request, service)).toBe(null)

  expect((await assign(request, service, code)).status()).toBe(200)
  const copy = await request.post(`/api/services/${service}/duplicate`, { data: { slug: `kopie-${unique()}` } })
  expect(copy.status(), await copy.text()).toBeLessThan(300)
  expect((await copy.json()).doc.shortCode ?? null).toBe(null)

  const rows = await (await request.get(`/api/short-code-entries?where[code][equals]=${code}`)).json()
  expect(rows.docs).toHaveLength(1)
  const id = rows.docs[0].id
  expect((await request.delete(`/api/short-code-entries/${id}`)).status()).toBe(403)
  expect((await request.patch(`/api/short-code-entries/${id}`, { data: { action: 'released' } })).status()).toBe(403)
  expect((await request.post('/api/short-code-entries', { data: { code: newCode(), action: 'released' } })).status()).toBe(403)
})

test('zwei gleichzeitige Vergaben desselben Kürzels: eine gelingt, eine ergibt 409', { tag: ['@dienste', '@api'] }, async ({ request }) => {
  const group = await createGroup(request)
  const first = await createService(request, group)
  const second = await createService(request, group)
  const code = newCode()
  const results = await Promise.all([assign(request, first, code), assign(request, second, code)])
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409])
  expect(await history(request, `code=${code}`)).toHaveLength(1)
})

// Gleichzeitiges Speichern: Die Tests halten eine Sperre in der Datenbank und erzwingen so die schädliche Reihenfolge.
// Ohne erreichbare Datenbank (lokales Docker-Compose ohne Port) werden sie übersprungen.
const DATABASE_URL = process.env.E2E_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/hostzero_status_test'

async function connect(): Promise<pg.Client | null> {
  const client = new pg.Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 3000 })
  try {
    await client.connect()
    return client
  } catch {
    return null
  }
}

/** Wartet, bis mindestens `count` Verbindungen an einer Sperre hängen. */
async function waitForBlocked(watch: pg.Client, count: number) {
  await expect
    .poll(async () => Number((await watch.query("SELECT COUNT(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'")).rows[0].n), { timeout: 60000 })
    .toBeGreaterThanOrEqual(count)
}

const storedService = async (request: APIRequestContext, id: number) => (await request.get(`/api/services/${id}?depth=0`)).json()

test('die Vergabe überschreibt keinen Ausfall, der währenddessen gemeldet wird', { tag: ['@dienste', '@api'] }, async ({ request }) => {
  const lock = await connect()
  const watch = await connect()
  test.skip(!lock || !watch, 'Datenbank nicht erreichbar (E2E_DATABASE_URL)')
  try {
    const service = await createService(request, await createGroup(request))
    const code = newCode()
    await lock!.query('BEGIN')
    await lock!.query('SELECT id FROM services WHERE id = $1 FOR UPDATE', [service])
    const assigned = assign(request, service, code)
    await waitForBlocked(watch!, 1)
    await lock!.query("UPDATE services SET status = 'major' WHERE id = $1", [service])
    await lock!.query('COMMIT')
    expect((await assigned).status()).toBe(200)
    expect(await storedService(request, service)).toMatchObject({ status: 'major', shortCode: code })
  } finally {
    await lock?.end()
    await watch?.end()
  }
})

test('ein gleichzeitiges Speichern des Dienstes löscht das Kürzel nicht', { tag: ['@dienste', '@api'] }, async ({ request }) => {
  const lock = await connect()
  const watch = await connect()
  test.skip(!lock || !watch, 'Datenbank nicht erreichbar (E2E_DATABASE_URL)')
  try {
    const service = await createService(request, await createGroup(request))
    const code = newCode()
    // Die Sperre der Einstellungen (Zeitzone der Laufzeit) hält das Speichern zwischen Lesen und Schreiben des Dienstes an
    await lock!.query('BEGIN')
    await lock!.query('LOCK TABLE settings IN ACCESS EXCLUSIVE MODE')
    const saved = request.patch(`/api/services/${service}?depth=0`, { data: { description: 'neu' } })
    await waitForBlocked(watch!, 1)
    const assigned = assign(request, service, code)
    await Promise.race([assigned, new Promise((resolve) => setTimeout(resolve, 5000))])
    await lock!.query('COMMIT')
    expect((await saved).status()).toBe(200)
    expect((await assigned).status()).toBe(200)
    expect(await storedService(request, service)).toMatchObject({ description: 'neu', shortCode: code })
  } finally {
    await lock?.end()
    await watch?.end()
  }
})

test('Produktmanager ändern nur das Kürzel in den eigenen Gruppen', { tag: ['@dienste', '@admin'] }, async ({ request, playwright }) => {
  const own = await createGroup(request)
  const foreign = await createGroup(request)
  const mine = await createService(request, own)
  const theirs = await createService(request, foreign)
  const area = await createArea(request, [own])
  const email = `kuerzel-${unique()}@example.com`
  const user = await request.post('/api/users', { data: { email, password: PASSWORD, name: 'Produktmanagement E2E', roles: ['produktmanager'], assignments: [{ role: 'produktmanager', areas: [area] }] } })
  expect(user.status(), await user.text()).toBe(201)
  const client = await loginAs(playwright, email)
  try {
    const code = newCode()
    expect((await assign(client, mine, code)).status()).toBe(200)
    expect((await assign(client, theirs, newCode())).status()).toBe(403)
    expect((await client.patch(`/api/services/${mine}`, { data: { name: 'Umbenannt' } })).status()).toBe(403)
    expect((await release(client, code)).status()).toBe(403)
    expect((await client.get(`/api/short-codes/history?code=${code}`)).status()).toBe(403)
    expect((await client.get(`/api/short-codes/history?service=${theirs}`)).status()).toBe(403)
    expect((await history(client, `service=${mine}`)).map((e) => e.userName)).toEqual(['Produktmanagement E2E'])
  } finally {
    await client.dispose()
    await request.delete(`/api/users/${(await user.json()).doc.id}`)
    await request.delete(`/api/areas/${area}`)
  }
})

test.describe('Oberfläche', { tag: ['@dienste', '@admin'] }, () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const context = await browser.newContext({ storageState: ADMIN_STORAGE_STATE, baseURL: ORIGIN })
    await warmUpAdmin(await context.newPage())
    await context.close()
  })

  test('Kürzel am Dienst speichern, belegtes melden und über die Liste freigeben', async ({ page, request }) => {
    const group = await createGroup(request)
    const first = await createService(request, group)
    const second = await createService(request, group)
    const code = newCode()
    const next = newCode()
    const field = page.locator('.short-code')
    const input = field.locator('#short-code-input')
    const save = field.getByRole('button', { name: /Save short code|Kürzel speichern/ })
    const confirm = field.getByRole('button', { name: /^(Confirm|Bestätigen)$/ })

    await page.goto(`/admin/collections/services/${first}`)
    await input.fill(code)
    await save.click()
    await expect(field.getByRole('alertdialog')).toContainText(/External systems|Externe Systeme/)
    await confirm.click()
    await expect(field.locator('.short-code__history li')).toHaveCount(1)
    await input.fill(next)
    await save.click()
    await confirm.click()
    await expect(field.locator('.short-code__history li').first()).toContainText(`${code} → ${next}`)
    expect(await storedCode(request, first)).toBe(next)

    // Das Speichern des Formulars danach lässt das Kürzel stehen
    await page.locator('#field-name').fill(`Umbenannt ${unique()}`)
    await page.locator('#action-save').click()
    await expect(page.locator('.payload-toast-container')).toContainText(/successfully|erfolgreich/i)
    expect(await storedCode(request, first)).toBe(next)

    await page.goto(`/admin/collections/services/${second}`)
    await input.fill(code)
    await save.click()
    await confirm.click()
    await expect(field.locator('.short-code__error')).toContainText(/taken|vergeben/)

    await page.goto('/admin/collections/short-code-entries')
    const item = page.getByTestId(`short-code-${code}`)
    await item.getByRole('button', { name: /^(Release|Freigeben)$/ }).click()
    const now = item.getByTestId('short-code-release-confirm')
    await expect(now).toBeDisabled()
    await item.locator('input').fill(code)
    await now.click()
    await expect(item).toContainText(/Released|Freigegeben/)
    expect((await assign(request, second, code)).status()).toBe(200)
  })
})
