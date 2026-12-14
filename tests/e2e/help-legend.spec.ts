import { expect } from '@playwright/test'
import { test } from '../utils/test'

/**
 * Legende der Störungsstufen in der Hilfe (Issue #389): Die Standardhilfe trägt die Markierung in „Statusseite lesen“ (Abschnitt
 * „Stufen“). Die Karte zeigt die fünf Stufen, drei davon mit Erklärung, und gilt unabhängig von den Einstellungen der Statusseite.
 * Sprache der Texte: Englisch oder Deutsch (DEFAULT_LANGUAGE).
 */
test.describe('Hilfe: Legende der Störungsstufen', { tag: ['@public', '@statusseite', '@hilfe'] }, () => {
  const LEVELS = /Betriebsbereit|Operational/
  const HINTS = [/spürbar langsamer|noticeably slower/, /einzelne Funktionen|individual functions/, /nicht nutzbar|not usable/]

  test('die Seite „Statusseite lesen“ zeigt die Karte mit fünf Stufen und drei Erklärungen', async ({ page }) => {
    await page.goto('/help/lesen', { waitUntil: 'load' })
    const legend = page.getByTestId('help-legend')
    await expect(legend).toBeVisible({ timeout: 60_000 })
    await expect(legend.getByRole('listitem')).toHaveCount(5)
    await expect(legend).toContainText(LEVELS)
    for (const hint of HINTS) await expect(legend).toContainText(hint)
    // Die Markierung steht nie als Text auf der Seite
    await expect(page.locator('.help-article')).not.toContainText(/<!--|legende -->/)
  })

  test('die Karte steht im Abschnitt „Stufen“, vor dem Abschnitt „Meldungen“', async ({ page }) => {
    await page.goto('/help/lesen', { waitUntil: 'load' })
    const legend = page.getByTestId('help-legend')
    await expect(legend).toBeVisible({ timeout: 60_000 })
    const order = await page.locator('.help-article').evaluate((article) => {
      const nodes = Array.from(article.querySelectorAll('h2, [data-testid="help-legend"]'))
      return nodes.map((node) => (node.matches('h2') ? 'h2' : 'legend'))
    })
    expect(order.slice(0, 3)).toEqual(['h2', 'legend', 'h2'])
  })
})
