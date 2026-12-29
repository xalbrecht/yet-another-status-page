import { expect, type Browser, type APIRequestContext } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE, resetAdminPreferences, warmUpAdmin } from '../utils/admin-auth'
import { withResetRetry } from '../utils/api-retry'

/**
 * Menü der Pflegeoberfläche (Issue #309): Gruppen je Rolle, Reihenfolge, zugeklappte Hilfsfunktionen, Kontrast der Überschriften.
 * Die Tests legen Benutzer je Rolle an und löschen sie am Ende. Sprache der Texte: Englisch oder Deutsch (DEFAULT_LANGUAGE).
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-menue-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

type Role = 'servicedesk' | 'produktmanager'

/** Einstellungsseiten, die nur mit dem Recht `settings.manage` Sinn haben (Issue #338). */
const SETTINGS_ITEMS = ['nav-global-settings', 'nav-global-email-settings', 'nav-global-sms-settings']
const SETTINGS_PATHS = ['/admin/globals/settings', '/admin/globals/email-settings', '/admin/globals/sms-settings']

async function userContext(browser: Browser, request: APIRequestContext, role: Role | string) {
  const email = `menue-${role}-${unique()}@example.com`
  const created = await request.post('/api/users', {
    data: { email, password: PASSWORD, roles: [role], assignments: [{ role, areas: ['all'] }] },
  })
  expect(created.status()).toBe(201)
  const id = (await created.json()).doc.id as number
  const login = await request.post('/api/users/login', { data: { email, password: PASSWORD } })
  expect(login.status()).toBe(200)
  const token = (await login.json()).token as string
  const context = await browser.newContext({
    baseURL: ORIGIN,
    storageState: { cookies: [{ name: 'payload-token', value: token, domain: new URL(ORIGIN).hostname, path: '/', httpOnly: true, secure: false, sameSite: 'Lax', expires: -1 }], origins: [] },
  })
  return { context, cleanup: async () => { await context.close(); await request.delete(`/api/users/${id}`) } }
}

/** Gruppen in Anzeigereihenfolge mit ihren Menüpunkten. */
async function readMenu(page: import('@playwright/test').Page) {
  await page.goto('/admin', { waitUntil: 'load' })
  await page.waitForSelector('.nav-group__toggle', { timeout: 120000 })
  return page.evaluate(() => {
    const wrap = document.querySelector('.nav__wrap')!
    const groups = [...wrap.querySelectorAll('.nav-group')]
    return groups
      .sort((a, b) => Number(getComputedStyle(a.parentElement!.classList.contains('nav-custom') ? a.parentElement! : a).order) - Number(getComputedStyle(b.parentElement!.classList.contains('nav-custom') ? b.parentElement! : b).order))
      .map((g) => ({
        label: g.querySelector('.nav-group__label')!.textContent!.trim(),
        open: g.querySelector('.nav-group__toggle')!.classList.contains('nav-group__toggle--open'),
        items: [...g.querySelectorAll('.nav__link')].map((a) => (a as HTMLElement).id),
      }))
  })
}

test.describe('Admin: Menü', { tag: ['@admin', '@system'] }, () => {
  test.describe.configure({ timeout: 120_000 })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  // Payload merkt sich je Benutzer, welche Gruppen zu sind: vor jedem Test auf den Ausgangszustand
  test.beforeEach(async ({ request }) => { await resetAdminPreferences(request) })

  test('Administrator: sieben Gruppen in fester Reihenfolge, Hilfsfunktionen und Hilfe zugeklappt', async ({ page }) => {
    const menu = await readMenu(page)
    expect(menu.map((g) => g.items.length > 0)).toEqual([true, true, true, true, true, true, true])
    // Status zuerst, Verfügbarkeit gleich danach, Hilfsfunktionen zuletzt
    expect(menu[0].items).toEqual(['nav-service-groups', 'nav-services', 'nav-short-code-entries', 'nav-incidents', 'nav-maintenances', 'nav-message-templates', 'nav-global-status-message'])
    expect(menu[1].items).toEqual(['nav-availability-report', 'nav-availability-settings'])
    expect(menu[5].items).toEqual(['nav-service-status-events', 'nav-recompute'])
    expect(menu[5].open).toBe(false)
    // Hilfe (Issue #367) steht als letzte Gruppe und ist zugeklappt
    expect(menu[6].items).toEqual(['nav-help'])
    expect(menu[6].open).toBe(false)
    expect(menu.slice(0, 5).every((g) => g.open)).toBe(true)
    // Das Statusprotokoll steht nicht mehr in der Gruppe „Status“
    expect(menu[0].items).not.toContain('nav-service-status-events')
    // Der Administrator hat das Recht settings.manage und sieht die drei Einstellungsseiten (Issue #338)
    expect(menu.flatMap((g) => g.items)).toEqual(expect.arrayContaining(SETTINGS_ITEMS))
  })

  test('Hilfsfunktionen klappen auf Klick auf, die Punkte öffnen ihre Seiten', async ({ page }) => {
    await page.goto('/admin', { waitUntil: 'load' })
    await page.waitForSelector('.nav-group__toggle')
    // Im schmalen Fenster ist das Menü zugeklappt: über den Knopf oben links öffnen
    if (!(await page.locator('.nav--nav-open').count())) await page.locator('.nav-toggler').first().click()
    const link = page.locator('#nav-recompute')
    await expect(link).toBeHidden()
    await page.locator('.nav-custom--helpers .nav-group__toggle').click()
    await expect(link).toBeVisible()
    await link.click()
    await expect(page).toHaveURL(/\/admin\/protokoll-pflege$/)
    // Jeder Menüpunkt führt auf eine vorhandene Seite: „Nothing found“ hat auch eine Überschrift (Fehler aus #309: hidden: true)
    for (const path of ['/admin/collections/service-status-events', '/admin/verfuegbarkeitsbericht', '/admin/globals/availability-settings', '/admin/protokoll-pflege']) {
      await page.goto(path, { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible({ timeout: 60000 })
      await expect(page.getByRole('heading', { level: 1 }).first(), path).not.toHaveText(/Nothing found|Nichts gefunden|Not found/i)
    }
  })

  test('ServiceDesk: keine Gruppen Verfügbarkeit und Hilfsfunktionen, keine leere Gruppe', async ({ browser, request }) => {
    const { context, cleanup } = await userContext(browser, request, 'servicedesk')
    try {
      const menu = await readMenu(await context.newPage())
      const ids = menu.flatMap((g) => g.items)
      expect(ids).not.toContain('nav-availability-report')
      expect(ids).not.toContain('nav-availability-settings')
      expect(ids).not.toContain('nav-service-status-events')
      expect(ids).not.toContain('nav-recompute')
      expect(ids).not.toContain('nav-global-status-message')
      // Die Liste der Kürzel gehört dem Administrator (Issue #421)
      expect(ids).not.toContain('nav-short-code-entries')
      for (const id of SETTINGS_ITEMS) expect(ids).not.toContain(id)
      expect(menu.every((g) => g.items.length > 0)).toBe(true)
      expect(menu[0].items).toContain('nav-incidents')
      // Jedes Konto mit Rolle sieht die Gruppe „Hilfe“ (die Seite „Grundlagen“ braucht kein Recht)
      expect(ids).toContain('nav-help')
      // ServiceDesk trägt media.manage und sieht „Medien“ (Issue #405)
      expect(ids).toContain('nav-media')
    } finally {
      await cleanup()
    }
  })

  test('Produktmanager: Verfügbarkeit und Hilfsfunktionen nur mit dem Statusprotokoll', async ({ browser, request }) => {
    const { context, cleanup } = await userContext(browser, request, 'produktmanager')
    try {
      const menu = await readMenu(await context.newPage())
      expect(menu[1].items).toEqual(['nav-availability-report'])
      expect(menu.flatMap((g) => g.items)).not.toContain('nav-availability-settings')
      expect(menu.find((g) => g.items.includes('nav-service-status-events'))?.items).toEqual(['nav-service-status-events'])
      expect(menu[menu.length - 1].items).toEqual(['nav-help'])
      expect(menu.flatMap((g) => g.items)).not.toContain('nav-recompute')
      expect(menu.flatMap((g) => g.items)).not.toContain('nav-global-status-message')
      for (const id of SETTINGS_ITEMS) expect(menu.flatMap((g) => g.items)).not.toContain(id)
      // Ohne media.manage entfällt „Medien“ (Issue #405)
      expect(menu.flatMap((g) => g.items)).not.toContain('nav-media')
      expect(menu.every((g) => g.items.length > 0)).toBe(true)
    } finally {
      await cleanup()
    }
  })

  for (const role of ['servicedesk', 'produktmanager'] as const) {
    test(`${role === 'servicedesk' ? 'ServiceDesk' : 'Produktmanager'}: die drei Einstellungsseiten ohne das Recht settings.manage sind nicht erreichbar, kein Knopf „Bearbeiten“`, async ({ browser, request }) => {
      const { context, cleanup } = await userContext(browser, request, role)
      try {
        const page = await context.newPage()
        for (const path of SETTINGS_PATHS) {
          await page.goto(path, { waitUntil: 'load', timeout: 120000 })
          await expect(page.getByRole('heading', { level: 1 }).first(), path).toHaveText(/Nothing found|Nichts gefunden|Not found/i, { timeout: 60000 })
          await expect(page.getByRole('link', { name: /^(Edit|Bearbeiten)$/ }), path).toHaveCount(0)
        }
        // Die Schnittstelle bleibt lesbar: die Statusseite braucht sie
        expect((await context.request.get('/api/globals/settings')).status()).toBe(200)
      } finally {
        await cleanup()
      }
    })
  }

  test('Produktmanager: „Medien“ ist ohne das Recht media.manage nicht erreichbar, die Schnittstelle bleibt öffentlich lesbar', async ({ browser, request, playwright }) => {
    const { context, cleanup } = await userContext(browser, request, 'produktmanager')
    try {
      const page = await context.newPage()
      await page.goto('/admin/collections/media', { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText(/Nothing found|Nichts gefunden|Not found/i, { timeout: 60000 })
      // Ohne Anmeldung: die Statusseite liest Bilder über die Schnittstelle
      const anonymous = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN }))
      expect((await anonymous.get('/api/media')).status()).toBe(200)
      await anonymous.dispose()
    } finally {
      await cleanup()
    }
  })

  test('Eigene Rolle mit settings.manage ohne media.manage: Einstellungen sichtbar, „Medien“ nicht, Bildauswahl öffnet', async ({ browser, request }) => {
    const roleId = `menue-${unique()}`
    expect((await request.post('/api/roles', { data: { id: roleId, name: roleId, rights: ['settings.manage'] } })).status()).toBe(201)
    const { context, cleanup } = await userContext(browser, request, roleId)
    try {
      const page = await context.newPage()
      const ids = (await readMenu(page)).flatMap((g) => g.items)
      // Fehler aus Issue #405: Der Benutzer kam ohne Feld matrix an und jede Seite blieb verborgen
      for (const id of SETTINGS_ITEMS) expect(ids).toContain(id)
      expect(ids).not.toContain('nav-media')
      // Die Auswahl eines Bildes in den Einstellungen öffnet trotz ausgeblendeter Sammlung die Liste „Medien“
      await page.goto('/admin/globals/settings', { waitUntil: 'load', timeout: 120000 })
      await page.getByText(/^(Appearance|Darstellung)$/).first().click()
      await page.getByRole('button', { name: /Choose from existing|Aus vorhandenen/i }).first().click()
      await expect(page.locator('[class*=drawer]').getByText(/^(Media|Medien)$/).first()).toBeVisible({ timeout: 60000 })
    } finally {
      await cleanup()
      await request.delete(`/api/roles/${roleId}`)
    }
  })

  test('Administrator: „Medien“ steht im Menü und die Seite öffnet', async ({ page }) => {
    expect((await readMenu(page)).flatMap((g) => g.items)).toContain('nav-media')
    await page.goto('/admin/collections/media', { waitUntil: 'load', timeout: 120000 })
    await expect(page.getByRole('heading', { level: 1 }).first()).not.toHaveText(/Nothing found|Nichts gefunden|Not found/i, { timeout: 60000 })
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`Gruppenüberschriften erreichen im ${scheme === 'light' ? 'hellen' : 'dunklen'} Design 4,5 : 1`, async ({ browser }) => {
      const context = await browser.newContext({ storageState: ADMIN_STORAGE_STATE, colorScheme: scheme, baseURL: ORIGIN })
      await context.addCookies([{ name: 'payload-theme', value: scheme, domain: new URL(ORIGIN).hostname, path: '/' }])
      const page = await context.newPage()
      await page.goto('/admin', { waitUntil: 'load' })
      await page.waitForSelector('.nav-group__toggle')
      const ratio = await page.evaluate(() => {
        const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
        const lum = (c: number[]) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2] }
        const label = document.querySelector('.nav-group__label')!
        // Hintergrund: erster nicht durchsichtiger Vorfahr
        let el: Element | null = label
        let bg = 'rgba(0, 0, 0, 0)'
        while (el && /rgba\(.*, 0\)$|transparent/.test(bg)) { bg = getComputedStyle(el).backgroundColor; el = el.parentElement }
        const [l1, l2] = [lum(rgb(getComputedStyle(label).color)), lum(rgb(bg))]
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
      })
      expect(ratio).toBeGreaterThanOrEqual(4.5)
      await context.close()
    })
  }
})
