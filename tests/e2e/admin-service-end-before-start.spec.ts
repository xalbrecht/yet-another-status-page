import { expect } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'
import { createService, createServiceGroup } from '../utils/payload-helpers'

/**
 * Ende vor Beginn im Admin-Formular eines Dienstes (Issue #308). Die Oberfläche nennt den Grund unter dem Feld „Ende“,
 * nicht nur den Feldnamen. Der Server lehnt das Speichern weiter ab (siehe `service-lifecycle-fields.spec.ts`).
 */
test.use({ storageState: ADMIN_STORAGE_STATE })

const REASON = /The end must not be before the start|Das Ende darf nicht vor dem Beginn liegen/

test.describe('Admin: Ende vor Beginn eines Dienstes', { tag: ['@admin', '@dienste'] }, () => {
  test.describe.configure({ timeout: 120_000 })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  test('nennt nach dem Speichern den Grund unter dem Feld Ende und speichert nichts', async ({ page, request }) => {
    const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
    const group = await createServiceGroup({ name: `Ende vor Beginn ${id}` })
    const service = await createService({
      name: `Ende vor Beginn ${id}`, group: group.id, startsAt: new Date(Date.UTC(2026, 2, 10, 12)).toISOString(),
    })

    await page.goto(`/admin/collections/services/${service.id}`)
    const endField = page.locator('#field-endsAt')
    await expect(endField).toBeVisible()
    // Das Formular muss hydriert sein, sonst geht die Eingabe verloren
    await page.waitForFunction(() => Object.keys(document.querySelector('#field-endsAt input') ?? {}).some((k) => k.startsWith('__reactProps')))
    const input = endField.locator('input').first()
    await input.click()
    await input.fill('Mar 5, 2026')
    await input.press('Enter')
    await page.keyboard.press('Escape')
    await page.locator('#action-save').click()

    // Der Grund steht im Feld (nicht nur der Feldname in der Meldung) und bleibt stehen
    const message = page.locator('.date-time-field', { has: endField }).locator('.field-error')
    await expect(message).toHaveText(REASON)
    await page.waitForTimeout(1500)
    await expect(message).toHaveText(REASON)

    const stored = await (await request.get(`/api/services/${service.id}?depth=0`)).json()
    expect(stored.endsAt ?? null).toBeNull()
  })

  test('der gleiche Tag für Beginn und Ende ist erlaubt und zeigt keine Meldung', async ({ page }) => {
    const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
    const group = await createServiceGroup({ name: `Gleicher Tag ${id}` })
    const service = await createService({
      name: `Gleicher Tag ${id}`, group: group.id, startsAt: new Date(Date.UTC(2026, 2, 10, 12)).toISOString(),
    })

    await page.goto(`/admin/collections/services/${service.id}`)
    const endField = page.locator('#field-endsAt')
    await expect(endField).toBeVisible()
    await page.waitForFunction(() => Object.keys(document.querySelector('#field-endsAt input') ?? {}).some((k) => k.startsWith('__reactProps')))
    const input = endField.locator('input').first()
    await input.click()
    await input.fill('Mar 10, 2026')
    await input.press('Enter')
    await page.keyboard.press('Escape')
    await expect(input).toHaveValue('Mar 10, 2026')
    await expect(page.locator('.date-time-field', { has: endField }).locator('.field-error')).toHaveCount(0)
    await page.locator('#action-save').click()
    await expect(page.locator('.date-time-field', { has: endField }).locator('.field-error')).toHaveCount(0)
  })
})
