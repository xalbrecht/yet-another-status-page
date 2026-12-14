import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { HelpLegend } from '../../src/components/help/HelpLegend'
import { legendItems } from '../../src/components/status/legend-items'
import { makeTranslators } from '../../src/lib/i18n/core'
import deJson from '../../locales/de.json' with { type: 'json' }
import enJson from '../../locales/en.json' with { type: 'json' }

/** Issue #389: Die Legende der Hilfe nutzt dieselben Stufen und Texte wie die der Statusseite, in der Sprache der Hilfe. */
for (const [name, site] of [['de', deJson.site], ['en', enJson.site]] as const) {
  test(`HelpLegend (${name}): fünf Stufen, drei davon mit Erklärung, Titel aus den Übersetzungen`, () => {
    const { t } = makeTranslators(site)
    const html = renderToStaticMarkup(<HelpLegend t={t} />)
    assert.equal((html.match(/<li /g) ?? []).length, 5)
    for (const item of legendItems) assert.ok(html.includes(t(item.labelKey)), item.labelKey)
    const hints = legendItems.flatMap((item) => (item.hintKey ? [t(item.hintKey)] : []))
    assert.equal(hints.length, 3)
    for (const hint of hints) assert.ok(html.includes(hint), hint)
    assert.ok(html.includes(t('legend.title')))
    assert.ok(!html.includes('status.') && !html.includes('legend.'), 'kein unübersetzter Schlüssel')
  })
}

test('Betriebsbereit und Wartung tragen keine Erklärung', () => {
  const byStatus = Object.fromEntries(legendItems.map((item) => [item.status, item.hintKey]))
  assert.equal(byStatus.operational, undefined)
  assert.equal(byStatus.maintenance, undefined)
  assert.ok(byStatus.degraded && byStatus.partial && byStatus.major)
})

test('StatusLegend und HelpLegend zeichnen aus derselben Liste: StatusLegend nutzt nur Schlüssel aus ihr und legend.*', () => {
  const source = readFileSync('src/components/status/StatusLegend.tsx', 'utf8')
  assert.ok(source.includes("from \"./legend-items\""), 'StatusLegend liest legendItems aus legend-items.ts')
  const keys = new Set([...source.matchAll(/['"]((?:status|legend)\.\w+)['"]/g)].map((match) => match[1]))
  const shared = new Set(legendItems.flatMap((item) => [item.labelKey, ...(item.hintKey ? [item.hintKey] : [])]))
  for (const key of keys) assert.ok(key.startsWith('legend.') || shared.has(key as never), `StatusLegend nennt ${key} außerhalb der gemeinsamen Liste`)
})
