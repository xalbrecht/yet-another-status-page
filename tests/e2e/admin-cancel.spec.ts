import { expect, type Page } from '@playwright/test'
import { test } from '../utils/test'
import { createService, createServiceGroup, createSubscriber } from '../utils/payload-helpers'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'

/**
 * Knopf „Abbrechen“ neben „Speichern“ (Issue #341): in Sammlungen und Globals, im Dialog „Rollen und Rechte“ und auf der
 * öffentlichen Seite „Auswahl ändern“. Ohne Änderungen geht es sofort zurück, mit Änderungen fragt Payload nach.
 */
/** Der Knopf ist ein Link („Cancel“ bzw. „Abbrechen“, je nach Sprache) in der Dokumentsteuerung. */
const cancelLink = (page: Page) => page.getByRole('link', { name: /^(Cancel|Abbrechen)$/ })

test.describe('Abbrechen im Admin', { tag: ['@admin', '@system'] }, () => {
  test.use({ storageState: ADMIN_STORAGE_STATE })

  test.beforeAll(async ({ browser }) => {
    const page = await (await browser.newContext({ storageState: ADMIN_STORAGE_STATE })).newPage()
    await warmUpAdmin(page)
  })

  async function newGroup() {
    const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
    return createServiceGroup({ name: `Abbrechen Gruppe ${id}`, icon: 'Server' })
  }

  test('Sammlung: ohne Änderung führt Abbrechen sofort zur Liste', async ({ page }) => {
    const group = await newGroup()
    await page.goto(`/admin/collections/service-groups/${group.id}`)
    await cancelLink(page).click()
    await expect(page).toHaveURL(/\/admin\/collections\/service-groups(\?.*)?$/)
  })

  test('Sammlung: mit Änderung fragt Payload nach, Bleiben behält das Formular', async ({ page }) => {
    const group = await newGroup()
    await page.goto(`/admin/collections/service-groups/${group.id}`)
    const name = page.locator('#field-name')
    await expect(name).toBeVisible()
    await name.fill(`${group.name} geändert`)
    await cancelLink(page).click()
    // Payloads Dialog „Seite verlassen“ (Texte aus Payload, je nach Sprache)
    const stay = page.getByRole('button', { name: /Stay on this page|Auf dieser Seite bleiben/ })
    const leave = page.getByRole('button', { name: /Leave anyway|Trotzdem verlassen/ })
    await expect(stay).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/service-groups/${group.id}$`))
    // Bleiben: Dialog zu, Eingabe unverändert
    await stay.click()
    await expect(stay).toBeHidden()
    await expect(name).toHaveValue(`${group.name} geändert`)
    // Verlassen: Liste
    await cancelLink(page).click()
    await leave.click()
    await expect(page).toHaveURL(/\/admin\/collections\/service-groups(\?.*)?$/)
  })

  test('Global: Abbrechen führt zum Dashboard', async ({ page }) => {
    await page.goto('/admin/globals/status-message')
    await cancelLink(page).click()
    await expect(page).toHaveURL(/\/admin\/?$/)
  })

  test('Dienst: Abbrechen steht links von Speichern', async ({ page }) => {
    const group = await newGroup()
    const service = await createService({ name: `Abbrechen Dienst ${Date.now()}`, group: group.id, startsAt: new Date(Date.now() - 86400000).toISOString() })
    await page.goto(`/admin/collections/services/${service.id}`)
    const cancel = await cancelLink(page).boundingBox()
    const save = await page.locator('#action-save').boundingBox()
    expect(cancel && save && cancel.x < save.x).toBe(true)
  })
})

test.describe('Abbrechen auf der Seite „Auswahl ändern“', { tag: ['@public', '@abonnenten'] }, () => {
  test('führt zur Startseite, ohne zu speichern', async ({ page, request }) => {
    const sub = await createSubscriber({ type: 'email', email: `abbrechen-${Date.now()}@example.test` })
    await page.goto(`/subscription/${sub.unsubscribeToken}`)
    await page.getByRole('link', { name: /Abbrechen|Cancel/ }).click()
    await expect(page).toHaveURL(/\/$/)
    const stored = (await (await request.get(`/api/subscribers/${sub.id}?depth=0`)).json()) as { allGroups?: boolean }
    expect(stored.allGroups).not.toBe(false)
  })
})
