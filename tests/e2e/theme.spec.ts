import { expect } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'
import { updateSettings } from '../utils/payload-helpers'

/**
 * Akzentfarbe und eigenes CSS aus den Einstellungen (Issue #456). Mit den Standardfarben gibt die Seite kein eigenes
 * Style-Element aus, sie sieht dann aus wie ohne die Felder.
 */
const DEFAULTS = { accentColor: '#2b303b', accentColorDark: '#eeeff1', customCss: '' }

test.describe('Akzentfarbe und eigenes CSS', { tag: ['@public', '@system'] }, () => {
  test.describe.configure({ mode: 'serial' })

  test.afterAll(async () => {
    await updateSettings(DEFAULTS)
  })

  test('ohne Änderung steht kein Theme-Style auf der Seite', async ({ page }) => {
    await updateSettings(DEFAULTS)
    await page.goto('/')
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.locator('style#site-theme')).toHaveCount(0)
  })

  test('Akzentfarbe und eigenes CSS wirken auf der öffentlichen Seite', async ({ page }) => {
    await updateSettings({ accentColor: '#2563eb', customCss: 'body{outline:3px solid rgb(1,2,3)}' })
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')
    // toContainText liest aus <style> keinen Text, deshalb der Inhalt des Elements
    await expect.poll(() => page.locator('style#site-theme').innerHTML()).toContain('--primary:221 83% 53%')
    await expect(page.locator('body')).toHaveCSS('outline-color', 'rgb(1, 2, 3)')
    // Die Regel gewinnt auch gegen den Wert aus globals.css
    const primary = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim())
    expect(primary).toBe('221 83% 53%')
  })

  test('auch die 404-Seite unbekannter Adressen bekommt Farbe und CSS', async ({ page }) => {
    await updateSettings({ ...DEFAULTS, accentColor: '#2563eb', customCss: 'body{outline:3px solid rgb(1,2,3)}' })
    const response = await page.goto('/gibt-es-nicht/auch-nicht')
    expect(response?.status()).toBe(404)
    await expect(page.locator('body')).toHaveCSS('outline-color', 'rgb(1, 2, 3)')
    await expect.poll(() => page.locator('style#site-theme').innerHTML()).toContain('--primary:221 83% 53%')
  })

  test('die helle Akzentfarbe ändert das dunkle Design nicht', async ({ page }) => {
    await updateSettings({ ...DEFAULTS, accentColor: '#2563eb' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/')
    await expect(page.locator('html')).toHaveClass(/(^| )dark( |$)/)
    // Wert von --primary im dunklen Design aus globals.css
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()))
      .toBe('220 10% 94%')
  })

  test('eine ungültige Farbe wird abgelehnt', async ({ request }) => {
    const response = await request.post('/api/globals/settings', { data: { accentColor: 'rot' } })
    expect(response.status()).toBe(400)
  })
})

test.describe('Einstellungen: Erscheinungsbild', { tag: ['@admin', '@system'] }, () => {
  test.use({ storageState: ADMIN_STORAGE_STATE })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  test('das Feld für eigenes CSS lässt sich ohne fremde Server ausfüllen', async ({ page }) => {
    // Der Code-Editor von Payload käme von einem CDN, hinter einer Firewall bliebe das Feld leer
    const external: string[] = []
    await page.route(/^https?:\/\/(?!localhost)/, (route) => {
      external.push(route.request().url())
      return route.abort()
    })
    await page.goto('/admin/globals/settings')
    await page.getByRole('button', { name: /^(Appearance|Erscheinungsbild)$/ }).click()
    await expect(page.locator('input[type="color"]')).toHaveCount(2)
    const field = page.locator('textarea#field-customCss')
    await field.fill('body{margin:0}')
    await expect(field).toHaveValue('body{margin:0}')
    expect(external.filter((url) => url.includes('monaco'))).toEqual([])
  })
})
