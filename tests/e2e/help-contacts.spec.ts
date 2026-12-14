import { expect, type APIRequestContext, type Browser } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'

/**
 * Kontakte der Hilfe (Issue #384): Der Administrator pflegt die Liste in den Einstellungen. Besucher sehen nur öffentliche Einträge
 * (Seite, Suchliste und Schnittstelle), Konten mit einer Rolle auch interne. Die Standardhilfe trägt die Markierung in „Statusseite
 * lesen“ (öffentlich) und „Grundlagen“ (Admin-Bereich).
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-kontakte-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
const HEADING = /Ansprechstellen|Contacts/
const PUBLIC_NAME = 'Servicedesk Beispiel'
const INTERNAL_NAME = 'Max Mustermann'
const CONTACTS = [
  { label: 'Fragen zur Statusseite', name: PUBLIC_NAME, email: 'status@example.org', visibility: 'public' },
  { label: 'Ansprechpartner Pflege', name: INTERNAL_NAME, phone: '+49 000 0000-200', visibility: 'internal' },
]

async function saveContacts(request: APIRequestContext, helpContacts: unknown[]) {
  const response = await request.post('/api/globals/settings', { data: { helpContacts } })
  expect(response.status(), await response.text()).toBe(200)
}

/** Browserkontext ohne Anmeldung. Der leere Zustand ist nötig: `browser.newContext()` erbt sonst den Admin aus `test.use`. */
const visitor = (browser: Browser) =>
  browser.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN }, storageState: { cookies: [], origins: [] } })

/** Konto mit der Rolle `servicedesk`, angemeldet in einem eigenen Browserkontext. */
async function accountContext(browser: Browser, request: APIRequestContext) {
  const email = `kontakte-${unique()}@example.com`
  const created = await request.post('/api/users', { data: { email, password: PASSWORD, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] } })
  expect(created.status(), await created.text()).toBe(201)
  const id = (await created.json()).doc.id as number
  const login = await request.post('/api/users/login', { data: { email, password: PASSWORD } })
  expect(login.status()).toBe(200)
  const token = (await login.json()).token as string
  const context = await browser.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: { Origin: ORIGIN },
    storageState: { cookies: [{ name: 'payload-token', value: token, domain: new URL(ORIGIN).hostname, path: '/', httpOnly: true, secure: false, sameSite: 'Lax', expires: -1 }], origins: [] },
  })
  return { context, cleanup: async () => { await context.close(); await request.delete(`/api/users/${id}`) } }
}

test.describe('Hilfe: Kontakte', { tag: ['@admin', '@statusseite', '@system', '@hilfe'] }, () => {
  test.describe.configure({ mode: 'serial', timeout: 180_000 })

  test.beforeAll(async ({ browser, playwright }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
    const request = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } }))
    await saveContacts(request, CONTACTS)
    await request.dispose()
  })

  test.afterAll(async ({ playwright }) => {
    const request = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } }))
    await saveContacts(request, [])
    await request.dispose()
  })

  test('Besucher: öffentliche Hilfeseite zeigt nur den öffentlichen Kontakt', async ({ browser }) => {
    const context = await visitor(browser)
    const page = await context.newPage()
    await page.goto('/help/lesen', { waitUntil: 'load', timeout: 120000 })
    await expect(page.getByRole('heading', { name: HEADING })).toBeVisible({ timeout: 60000 })
    await expect(page.getByText(PUBLIC_NAME)).toBeVisible()
    await expect(page.getByRole('link', { name: 'status@example.org' })).toHaveAttribute('href', 'mailto:status@example.org')
    await expect(page.getByText(INTERNAL_NAME)).toHaveCount(0)
    expect(await page.content()).not.toContain(INTERNAL_NAME)
    await context.close()
  })

  test('Besucher: Suchliste und Schnittstelle verraten keine internen Kontakte', async ({ browser }) => {
    const context = await visitor(browser)
    const search = await context.request.get('/api/help/search-index?audience=public')
    expect(search.status()).toBe(200)
    const body = await search.text()
    expect(body).toContain(PUBLIC_NAME)
    expect(body).not.toContain(INTERNAL_NAME)
    const settings = await context.request.get('/api/globals/settings?depth=0')
    expect(settings.status()).toBe(200)
    const text = await settings.text()
    expect(text).not.toContain(PUBLIC_NAME)
    expect(text).not.toContain(INTERNAL_NAME)
    expect((JSON.parse(text) as { helpContacts?: unknown[] }).helpContacts ?? []).toEqual([])
    await context.close()
  })

  test('Konto mit Rolle: sieht auch den internen Kontakt, in Seite, Suchliste und Schnittstelle', async ({ browser, request }) => {
    const { context, cleanup } = await accountContext(browser, request)
    try {
      const page = await context.newPage()
      await page.goto('/help/lesen', { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByText(INTERNAL_NAME)).toBeVisible({ timeout: 60000 })
      await expect(page.getByText(/\(intern\)|\(internal\)/)).toBeVisible()
      expect(await (await context.request.get('/api/help/search-index?audience=public')).text()).toContain(INTERNAL_NAME)
      const settings = await (await context.request.get('/api/globals/settings?depth=0')).text()
      expect(settings).toContain(INTERNAL_NAME)
    } finally {
      await cleanup()
    }
  })

  test('Admin-Hilfe: „Grundlagen“ zeigt beide Kontakte', async ({ page }) => {
    await page.goto('/admin/help/grundlagen', { waitUntil: 'load', timeout: 120000 })
    await expect(page.getByRole('heading', { name: HEADING })).toBeVisible({ timeout: 60000 })
    await expect(page.getByText(PUBLIC_NAME)).toBeVisible()
    await expect(page.getByText(INTERNAL_NAME)).toBeVisible()
  })

  test('Einstellungen: Reiter „Hilfe“ nennt Bezeichnung und Sichtbarkeit je Zeile', async ({ page }) => {
    await page.goto('/admin/globals/settings', { waitUntil: 'load', timeout: 120000 })
    await page.getByRole('button', { name: /^(Help|Hilfe)$/ }).click({ timeout: 60000 })
    const labels = page.getByTestId('help-contact-row-label')
    await expect(labels).toHaveCount(2, { timeout: 30000 })
    await expect(labels.nth(0)).toHaveText(/Fragen zur Statusseite \((Public|Öffentlich)\)/)
    await expect(labels.nth(1)).toHaveText(/Ansprechpartner Pflege \((Internal|Intern)\)/)
  })

  test('Ohne Einträge entfällt der Abschnitt samt Überschrift', async ({ browser, request }) => {
    await saveContacts(request, [])
    const context = await visitor(browser)
    const page = await context.newPage()
    await page.goto('/help/lesen', { waitUntil: 'load', timeout: 120000 })
    await expect(page.locator('main h1, main h2').first()).toBeVisible({ timeout: 60000 })
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0)
    expect(await page.content()).not.toContain('kontakte -->')
    await context.close()
  })
})
