import { expect } from '@playwright/test'
import { test } from '../utils/test'

/**
 * Die Schrift Inter kommt vom eigenen Server (Issue #354): Die Startseite lädt eine woff2-Datei unter /_next/ und fragt
 * keinen Google-Host an. Läuft der Server ohne Verbindung zu Google, bleibt das Aussehen gleich.
 */
test.describe('Schrift', { tag: ['@public', '@statusseite'] }, () => {
  test('Inter wird vom eigenen Server geladen, kein Abruf bei Google', async ({ page }) => {
    const urls: string[] = []
    page.on('request', (request) => urls.push(request.url()))
    await page.goto('/', { waitUntil: 'load', timeout: 120000 })
    // Die Schrift lädt, sobald ein Text sie braucht
    await expect.poll(() => page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((face) => face.status === 'loaded').length }), { timeout: 30000 }).toBeGreaterThan(0)

    const fontFiles = urls.filter((url) => /\.woff2(\?|$)/.test(url))
    expect(fontFiles.length).toBeGreaterThan(0)
    for (const url of fontFiles) expect(new URL(url).origin).toBe(new URL(page.url()).origin)
    expect(urls.filter((url) => /fonts\.(googleapis|gstatic)\.com/.test(url))).toEqual([])
  })
})
