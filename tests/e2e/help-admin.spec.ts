import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'

/**
 * Admin-Hilfe (Issue #367): Kapitel und FAQ im Admin-Bereich, je Konto nach Recht. Die Tests laufen gegen die Standardhilfe in `help/`
 * (`users.manage` für „Benutzerkonten und Rechte“, die Seite „Grundlagen“ ohne Recht). Sprache der Texte: Englisch oder Deutsch.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-hilfe-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
const BASICS = /Grundlagen der Administration|Administration basics/
const ACCOUNTS = /Benutzerkonten und Rechte|User accounts and rights/
const ACCOUNTS_ID = 'konten'
const NOT_FOUND = /Nothing found|Nichts gefunden|Not found|Nicht gefunden/i

/** Konto mit der Rolle `role` (Grundrolle oder eigene Rolle), eingeloggt in einem eigenen Browserkontext. */
async function userContext(browser: Browser, request: APIRequestContext, role: string) {
  const email = `hilfe-${role}-${unique()}@example.com`
  const created = await request.post('/api/users', { data: { email, password: PASSWORD, roles: [role], assignments: [{ role, areas: ['all'] }] } })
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

async function openHelp(page: Page, path = '/admin/help') {
  await page.goto(path, { waitUntil: 'load', timeout: 120000 })
  await expect(page.locator('[data-testid="help-admin"], .not-found, h1').first()).toBeVisible({ timeout: 60000 })
}

async function hydrated(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('#help-search')
    return !!el && Object.keys(el).some((key) => key.startsWith('__reactProps'))
  })
}

test.describe('Admin: Hilfe', { tag: ['@admin', '@system', '@hilfe'] }, () => {
  test.describe.configure({ timeout: 180_000 })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  test('Admin: Kapitelleiste mit Konten und Grundlagen, Gruppe „Hilfe“ im Menü', async ({ page }) => {
    await openHelp(page)
    const nav = page.getByRole('navigation', { name: /Kapitel|Chapters/ })
    await expect(nav.getByRole('link', { name: ACCOUNTS })).toBeVisible()
    await expect(nav.getByRole('link', { name: BASICS })).toBeVisible()
    await expect(page.locator('#nav-help')).toHaveCount(1)
    await page.goto(`/admin/help/${ACCOUNTS_ID}`, { waitUntil: 'load', timeout: 120000 })
    await expect(page.getByRole('heading', { level: 1, name: ACCOUNTS })).toBeVisible({ timeout: 60000 })
  })

  test('ServiceDesk: keine Kontenseite in Leiste, Adresse und Suchliste', async ({ browser, request }) => {
    const { context, cleanup } = await userContext(browser, request, 'servicedesk')
    try {
      const page = await context.newPage()
      await openHelp(page)
      const nav = page.getByRole('navigation', { name: /Kapitel|Chapters/ })
      await expect(nav.getByRole('link', { name: BASICS })).toBeVisible()
      await expect(nav.getByRole('link', { name: ACCOUNTS })).toHaveCount(0)
      await expect(page.locator('#nav-help')).toHaveCount(1)

      // Die Kontenseite gibt es für dieses Konto nicht: Adresse „nicht gefunden“, Suchliste ohne ihren Text
      await page.goto(`/admin/help/${ACCOUNTS_ID}`, { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText(NOT_FOUND, { timeout: 60000 })
      await expect(page.getByRole('heading', { level: 1, name: ACCOUNTS })).toHaveCount(0)
      const list = await context.request.get('/api/help/search-index?audience=admin')
      expect(list.status()).toBe(200)
      const entries = (await list.json()).entries as { id: string; title: string; text: string }[]
      expect(entries.map((entry) => entry.id)).toContain('grundlagen')
      expect(entries.map((entry) => entry.id)).not.toContain(ACCOUNTS_ID)
      // Bildroute: die Seite ist unbekannt, die Antwort verrät nichts
      expect((await context.request.get(`/api/help/asset/${ACCOUNTS_ID}/bilder/x.png`)).status()).toBe(404)
    } finally {
      await cleanup()
    }
  })

  test('Rolle ohne Rechte: sieht Grundlagen, aber nicht die Kontenseite', async ({ browser, request }) => {
    const roleId = `hilfe-leer-${unique()}`
    const role = await request.post('/api/roles', { data: { id: roleId, name: `Rolle ${roleId}`, rights: [] } })
    expect(role.status(), await role.text()).toBe(201)
    const { context, cleanup } = await userContext(browser, request, roleId)
    try {
      const page = await context.newPage()
      await openHelp(page)
      const nav = page.getByRole('navigation', { name: /Kapitel|Chapters/ })
      await expect(nav.getByRole('link', { name: BASICS })).toBeVisible()
      await expect(nav.getByRole('link', { name: ACCOUNTS })).toHaveCount(0)
    } finally {
      await cleanup()
      await request.delete(`/api/roles/${roleId}`)
    }
  })

  test('anonym: /admin/help führt zur Anmeldung, die Suchliste verlangt ein Konto', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } })
    try {
      const page = await context.newPage()
      await page.goto('/admin/help', { waitUntil: 'load', timeout: 120000 })
      await expect(page).toHaveURL(/\/admin\/login/, { timeout: 60000 })
      await expect(page.locator('[data-testid="help-admin"]')).toHaveCount(0)
      expect((await context.request.get('/api/help/search-index?audience=admin')).status()).toBe(401)
    } finally {
      await context.close()
    }
  })

  test('Sofortsuche im Admin filtert die Kapitelleiste', async ({ page }) => {
    await openHelp(page)
    await hydrated(page)
    const nav = page.getByRole('navigation', { name: /Kapitel|Chapters/ })
    const search = page.locator('#help-search')
    await search.focus()
    await search.fill('zzz-gibt-es-nicht-zzz')
    await expect(nav.getByRole('link')).toHaveCount(0)
    await search.fill('')
    await expect(nav.getByRole('link', { name: BASICS })).toBeVisible()
    await search.fill((await nav.getByRole('link', { name: BASICS }).innerText()).trim())
    await expect(nav.getByRole('link', { name: BASICS })).toBeVisible()
    await expect(nav.getByRole('link', { name: ACCOUNTS })).toHaveCount(0)
  })
})
