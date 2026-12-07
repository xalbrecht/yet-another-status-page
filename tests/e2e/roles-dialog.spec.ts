import { expect, type APIRequestContext, type Browser } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'

/**
 * Dialog „Rollen und Rechte“ (Issue #326): Matrix aus Rechten und Rollen unter `/admin/collections/roles`, nur für Admin.
 * Die Tests laufen als Admin (storageState aus `global-setup.ts`), legen eigene Rollen an und räumen am Ende auf.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })
test.describe.configure({ mode: 'serial' })

const PASSWORD = 'e2e-rollendialog-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

const getRole = async (request: APIRequestContext, id: string) => {
  const response = await request.get(`/api/roles/${id}?depth=0`)
  return response.status() === 200 ? ((await response.json()) as { id: string; name: string; rights: string[] }) : null
}

test.describe('Rollen und Rechte', { tag: ['@admin', '@system'] }, () => {
  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  test('Matrix zeigt die Grundrollen, Admin fest, zwei gesperrte Zeilen', async ({ page }) => {
    await page.goto('/admin/collections/roles', { waitUntil: 'load', timeout: 120000 })
    await expect(page.getByTestId('roles-matrix')).toBeVisible({ timeout: 60000 })
    for (const id of ['admin', 'servicedesk', 'produktmanager']) await expect(page.getByTestId(`role-head-${id}`)).toBeVisible()
    // Admin: alle Rechte, nicht änderbar, nicht löschbar, Name nicht änderbar
    await expect(page.getByTestId('right-users.manage-admin')).toBeChecked()
    await expect(page.getByTestId('right-users.manage-admin')).toBeDisabled()
    await expect(page.getByTestId('role-name-admin')).toHaveCount(0)
    await expect(page.getByTestId('role-delete-admin')).toHaveCount(0)
    // Vorgabe ServiceDesk: Störungen ändern ja, Benutzer nein
    await expect(page.getByTestId('right-incidents.write-servicedesk')).toBeChecked()
    await expect(page.getByTestId('right-users.manage-servicedesk')).not.toBeChecked()
    // Gesperrte Zeilen: nur in der Admin-Spalte angehakt, nirgends änderbar
    for (const key of ['assign', 'define']) {
      const boxes = page.getByTestId(`locked-row-${key}`).locator('input[type=checkbox]')
      await expect(boxes.first()).toBeChecked()
      for (let index = 0; index < (await boxes.count()); index++) await expect(boxes.nth(index)).toBeDisabled()
    }
    // Grundrollen sind nicht löschbar
    await expect(page.getByTestId('role-delete-servicedesk')).toHaveCount(0)
    await expect(page.getByTestId('role-undeletable-servicedesk')).toBeVisible()
  })

  test('Rolle anlegen, Rechte ändern, speichern und löschen', async ({ page, request }) => {
    const name = `E2E Beobachter ${unique()}`
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    try {
      await page.goto('/admin/collections/roles', { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByTestId('roles-matrix')).toBeVisible({ timeout: 60000 })
      // React muss hydriert sein, sonst geht die Eingabe verloren
      await page.waitForFunction(() => Object.keys(document.querySelector('[data-testid="new-role-add"]') ?? {}).some((key) => key.startsWith('__reactProps')))
      await page.getByTestId('new-role-name').fill(name)
      await page.getByTestId('new-role-add').click()
      await expect(page.getByTestId(`role-head-${id}`)).toBeVisible()
      expect(await getRole(request, id)).toMatchObject({ name, rights: [] })

      // Rechte ändern: erst nach „Speichern“ gespeichert
      await page.getByTestId(`right-incidents.read-${id}`).check()
      await page.getByTestId(`right-report.view-${id}`).check()
      await expect(page.getByTestId('roles-status')).toContainText('2')
      expect((await getRole(request, id))?.rights).toEqual([])
      await page.getByTestId('roles-save').click()
      // „Speichern“ ist auch während des Speicherns gesperrt: auf das Ergebnis warten, nicht auf den Knopf
      await expect.poll(async () => ((await getRole(request, id))?.rights ?? []).sort()).toEqual(['incidents.read', 'report.view'])
      await expect(page.getByTestId('roles-status')).toContainText(/Saved|Gespeichert/)

      // Verwerfen setzt zurück
      await page.getByTestId(`right-media.manage-${id}`).check()
      await page.getByTestId('roles-discard').click()
      await expect(page.getByTestId(`right-media.manage-${id}`)).not.toBeChecked()

      // Umbenennen
      await page.getByTestId(`role-name-${id}`).fill(`${name} neu  `)
      await page.getByTestId('roles-save').click()
      await expect.poll(async () => (await getRole(request, id))?.name).toBe(`${name} neu`)
      // Leerzeichen am Rand sind gekürzt, die Leiste meldet keine ungespeicherten Änderungen mehr
      await expect(page.getByTestId('roles-status')).toContainText(/Saved|Gespeichert/)

      // Löschen mit Rückfrage
      await page.getByTestId(`role-delete-${id}`).click()
      await page.getByTestId(`role-delete-confirm-${id}`).click()
      await expect(page.getByTestId(`role-head-${id}`)).toHaveCount(0)
      expect(await getRole(request, id)).toBeNull()
    } finally {
      await request.delete(`/api/roles/${id}`)
    }
  })

  test('„Dienstgruppen zuweisen“ setzt „Benutzer“ mit und „Benutzer“ aus nimmt es zurück (Issue #335)', async ({ page, request }) => {
    const name = `E2E Bereichsadmin ${unique()}`
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    try {
      await page.goto('/admin/collections/roles', { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByTestId('roles-matrix')).toBeVisible({ timeout: 60000 })
      await page.waitForFunction(() => Object.keys(document.querySelector('[data-testid="new-role-add"]') ?? {}).some((key) => key.startsWith('__reactProps')))
      await page.getByTestId('new-role-name').fill(name)
      await page.getByTestId('new-role-add').click()
      await expect(page.getByTestId(`role-head-${id}`)).toBeVisible()

      await page.getByTestId(`right-groups.assign-${id}`).check()
      await expect(page.getByTestId(`right-users.manage-${id}`)).toBeChecked()
      await page.getByTestId('roles-save').click()
      await expect.poll(async () => ((await getRole(request, id))?.rights ?? []).sort()).toEqual(['groups.assign', 'users.manage'])

      await page.getByTestId(`right-users.manage-${id}`).uncheck()
      await expect(page.getByTestId(`right-groups.assign-${id}`)).not.toBeChecked()
    } finally {
      await request.delete(`/api/roles/${id}`)
    }
  })

  test('doppelte und leere Namen werden abgewiesen', async ({ page }) => {
    await page.goto('/admin/collections/roles', { waitUntil: 'load', timeout: 120000 })
    await expect(page.getByTestId('roles-matrix')).toBeVisible({ timeout: 60000 })
    await page.waitForFunction(() => Object.keys(document.querySelector('[data-testid="new-role-add"]') ?? {}).some((key) => key.startsWith('__reactProps')))
    await page.getByTestId('new-role-add').click()
    await expect(page.getByTestId('new-role-error')).toBeVisible()
    await page.getByTestId('new-role-name').fill('ServiceDesk')
    await page.getByTestId('new-role-add').click()
    await expect(page.getByTestId('new-role-error')).toContainText('servicedesk')
  })

  test('eine Rolle mit Benutzer lässt sich nicht löschen', async ({ page, request }) => {
    const id = `e2e-mit-benutzer-${unique()}`
    const email = `rollendialog-${unique()}@example.com`
    expect((await request.post('/api/roles', { data: { id, name: id, rights: ['incidents.read'] } })).status()).toBe(201)
    const user = await request.post('/api/users', { data: { email, password: PASSWORD, roles: [id], assignments: [{ role: id, areas: ['all'] }] } })
    expect(user.status(), await user.text()).toBe(201)
    const userId = (await user.json()).doc.id as number
    try {
      await page.goto('/admin/collections/roles', { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByTestId(`role-head-${id}`)).toBeVisible({ timeout: 60000 })
      await expect(page.getByTestId(`role-delete-${id}`)).toHaveCount(0)
      await expect(page.getByTestId(`role-undeletable-${id}`)).toContainText('1')
    } finally {
      await request.delete(`/api/users/${userId}`)
      await request.delete(`/api/roles/${id}`)
    }
  })

  test('lehnt der Server das Löschen ab, nennt der Dialog den Grund', async ({ page, request }) => {
    const id = `e2e-grund-${unique()}`
    const email = `rollendialog-grund-${unique()}@example.com`
    expect((await request.post('/api/roles', { data: { id, name: id, rights: [] } })).status()).toBe(201)
    let userId: number | null = null
    try {
      await page.goto('/admin/collections/roles', { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByTestId(`role-head-${id}`)).toBeVisible({ timeout: 60000 })
      await page.waitForFunction(() => Object.keys(document.querySelector('[data-testid="new-role-add"]') ?? {}).some((key) => key.startsWith('__reactProps')))
      // Ein zweiter Admin weist die Rolle nach dem Laden der Seite zu: die Seite zeigt noch „0 Benutzer“
      const user = await request.post('/api/users', { data: { email, password: PASSWORD, roles: [id], assignments: [{ role: id, areas: ['all'] }] } })
      expect(user.status(), await user.text()).toBe(201)
      userId = (await user.json()).doc.id as number
      await page.getByTestId(`role-delete-${id}`).click()
      await page.getByTestId(`role-delete-confirm-${id}`).click()
      await expect(page.getByTestId('roles-error')).toContainText(/still assigned|noch Benutzern|zugewiesen/i)
      await expect(page.getByTestId('roles-error')).not.toContainText(/Something went wrong|unknown error/i)
    } finally {
      if (userId !== null) await request.delete(`/api/users/${userId}`)
      await request.delete(`/api/roles/${id}`)
    }
  })

  test('ServiceDesk sieht weder Menüpunkt noch Seite', async ({ browser, request }) => {
    const email = `rollendialog-sd-${unique()}@example.com`
    const created = await request.post('/api/users', { data: { email, password: PASSWORD, roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] } })
    expect(created.status(), await created.text()).toBe(201)
    const userId = (await created.json()).doc.id as number
    const context = await userContext(browser, request, email)
    try {
      const page = await context.newPage()
      await page.goto('/admin', { waitUntil: 'load', timeout: 120000 })
      await page.waitForSelector('.nav-group__toggle', { timeout: 120000 })
      await expect(page.locator('#nav-roles')).toHaveCount(0)
      await page.goto('/admin/collections/roles', { waitUntil: 'load', timeout: 120000 })
      await expect(page.getByTestId('roles-matrix')).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText(/Nothing found|Nichts gefunden|Not found/i, { timeout: 60000 })
      // Auch die Standardansichten zum Anlegen und Bearbeiten sind nicht erreichbar
      for (const path of ['/admin/collections/roles/create', '/admin/collections/roles/servicedesk']) {
        await page.goto(path, { waitUntil: 'load', timeout: 120000 })
        await expect(page.getByRole('heading', { level: 1 }).first(), path).toHaveText(/Nothing found|Nichts gefunden|Not found/i, { timeout: 60000 })
      }
    } finally {
      await context.close()
      await request.delete(`/api/users/${userId}`)
    }
  })
})

async function userContext(browser: Browser, request: APIRequestContext, email: string) {
  const login = await request.post('/api/users/login', { data: { email, password: PASSWORD } })
  expect(login.status()).toBe(200)
  const token = (await login.json()).token as string
  return browser.newContext({
    baseURL: ORIGIN,
    storageState: { cookies: [{ name: 'payload-token', value: token, domain: new URL(ORIGIN).hostname, path: '/', httpOnly: true, secure: false, sameSite: 'Lax', expires: -1 }], origins: [] },
  })
}
