import { expect, type Page } from '@playwright/test'
import { test } from '../utils/test'

/**
 * Öffentliche Hilfe (Issue #366): Kapitel und FAQ aus dem Hilfeordner (Standardhilfe), ohne Anmeldung. Die Tests laufen ohne
 * eigenen `HELP_DIR`, also gegen die Standardhilfe in `help/`. Sprache der Texte: Englisch oder Deutsch (DEFAULT_LANGUAGE).
 */
test.describe('Öffentliche Hilfe', { tag: ['@public', '@statusseite', '@hilfe'] }, () => {
  const HELP_LINK = /^(Hilfe|Help)$/
  const FIRST_TITLE = /Statusseite lesen|Reading the status page/
  const FAQ_TITLE = /Häufige Fragen|Frequently asked questions/
  // Kommt in beiden Sprachen nur in der FAQ vor („Spam-Ordner“, „spam folder“)
  const FAQ_ONLY_WORD = 'spam'

  /** Wartet, bis React die Suche übernommen hat, sonst geht das Tippen ins Leere. */
  async function hydrated(page: Page) {
    await page.waitForFunction(() => {
      const el = document.querySelector('#help-search')
      return !!el && Object.keys(el).some((key) => key.startsWith('__reactProps'))
    })
  }

  test('der Link „Hilfe“ in der Kopfzeile führt zur ersten Seite', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('banner').getByRole('link', { name: HELP_LINK }).click()
    // Die Seite wird beim ersten Aufruf im Entwicklungsmodus erst übersetzt
    await expect(page).toHaveURL(/\/help$/, { timeout: 60_000 })
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(FIRST_TITLE, { timeout: 30_000 })
  })

  test('die Kapitelleiste nennt nur öffentliche Seiten, die FAQ klappt Fragen auf', async ({ page }) => {
    await page.goto('/help')
    const nav = page.getByRole('navigation', { name: /Kapitel|Chapters/ })
    await expect(nav.getByRole('link')).toHaveCount(2)
    await nav.getByRole('link', { name: FAQ_TITLE }).click()
    await expect(page).toHaveURL(/\/help\/faq$/)
    const questions = page.locator('details > summary')
    // Die Adresse wechselt schon beim Ladeplatzhalter: auf die Fragen warten, `count()` wartet nicht
    await expect(questions.nth(1)).toBeVisible({ timeout: 30_000 })
    const first = page.locator('details').first()
    await expect(first).not.toHaveAttribute('open', '')
    await first.locator('summary').click()
    await expect(first).toHaveAttribute('open', '')
  })

  test('die Suche filtert die Kapitelleiste sofort beim Tippen', async ({ page }) => {
    await page.goto('/help')
    await hydrated(page)
    const nav = page.getByRole('navigation', { name: /Kapitel|Chapters/ })
    await page.locator('#help-search').fill(FAQ_ONLY_WORD)
    await expect(nav.getByRole('link')).toHaveCount(1)
    await expect(nav.getByRole('link')).toHaveText(FAQ_TITLE)
    await page.locator('#help-search').fill('gibt-es-nirgends-xyz')
    await expect(nav.getByRole('link')).toHaveCount(0)
    await expect(nav.getByRole('status')).toBeVisible()
    await page.locator('#help-search').fill('')
    await expect(nav.getByRole('link')).toHaveCount(2)
  })

  test('Sonderzeichen in der Suche werden wörtlich genommen und lösen keinen Fehler aus', async ({ page }) => {
    await page.goto('/help')
    await hydrated(page)
    for (const query of ['(', '[', '\\', '%', '.*', '<script>']) {
      await page.locator('#help-search').fill(query)
      await expect(page.getByRole('navigation', { name: /Kapitel|Chapters/ }).getByRole('link')).toHaveCount(0)
    }
  })

  test('die Adresse mit ?q= zeigt schon beim ersten Aufruf nur die Treffer', async ({ page }) => {
    await page.goto(`/help?q=${FAQ_ONLY_WORD}`)
    const nav = page.getByRole('navigation', { name: /Kapitel|Chapters/ })
    await expect(nav.getByRole('link')).toHaveCount(1)
    await expect(nav.getByRole('link')).toHaveText(FAQ_TITLE)
  })

  // Die Statusseite streamt (loading.tsx), der Status steht dann schon auf 200: Geprüft wird die angezeigte Seite, nicht der Statuscode.
  test('Admin-Seiten, unbekannte Seiten und tiefe Pfade zeigen „nicht gefunden“ und keinen Text einer Admin-Seite, auch anonym', async ({ page }) => {
    for (const path of ['/help/grundlagen', '/help/konten', '/help/gibt-es-nicht', '/help/lesen/zu/tief']) {
      await page.goto(path)
      await expect(page.getByText(/Page Not Found|Seite nicht gefunden/), path).toBeVisible()
      await expect(page.getByText(/Administration basics|Grundlagen der Administration|User accounts and rights|Benutzerkonten und Rechte/), path).toHaveCount(0)
    }
  })

  test('Suchliste: öffentlich offen und ohne Admin-Texte, Admin ohne Anmeldung 401, falsche Zielgruppe 400', async ({ request }) => {
    const open = await request.get('/api/help/search-index?audience=public')
    expect(open.status()).toBe(200)
    const entries = (await open.json()).entries as Array<{ id: string; title: string; text: string }>
    expect(entries.map((entry) => entry.id)).toEqual(['lesen', 'faq'])
    expect((await request.get('/api/help/search-index?audience=admin')).status()).toBe(401)
    expect((await request.get('/api/help/search-index?audience=alle')).status()).toBe(400)
    expect((await request.get('/api/help/search-index')).status()).toBe(400)
  })

  test('Bildroute: Admin-Seite anonym, fremde Endung, unbekannte Seite und ausbrechende Pfade ergeben 404', async ({ request }) => {
    for (const path of [
      '/api/help/asset/grundlagen/bild.png',
      '/api/help/asset/lesen/index.json',
      '/api/help/asset/lesen/lesen.md',
      '/api/help/asset/gibt-es-nicht/bild.png',
      '/api/help/asset/lesen/..%2findex.png',
      '/api/help/asset/lesen/%2e%2e/%2e%2e/package.png',
    ]) {
      expect((await request.get(path)).status(), path).toBe(404)
    }
  })
})
