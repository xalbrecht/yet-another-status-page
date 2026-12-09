import { test as base } from '@playwright/test'
import { withResetRetry } from './api-retry'

/**
 * `test` der E2E-Tests (Issue #332). Wie das `test` von Playwright, nur dass der Fixture `request` Lesezugriffe nach einem
 * Verbindungsabbruch (`ECONNRESET`, `socket hang up`) wiederholt, `DELETE` einmal (Ursache und Erklärung in `api-retry.ts`,
 * Issue #278 und #343).
 * Jede Spec importiert `test` von hier, `expect` und die Typen weiter aus `@playwright/test`.
 */
export const test = base.extend({
  request: async ({ request }, use) => {
    // `use` ist der Rückruf von Playwright, kein React-Hook
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(withResetRetry(request))
  },
})
