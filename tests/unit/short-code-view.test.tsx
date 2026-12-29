import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ReactElement } from 'react'
import { renderToStaticMarkup as renderPlain } from 'react-dom/server'
import { withAdminText } from './i18n-helpers'
import { codeOverview, historyLines, type HistoryEntry } from '@/lib/short-code-history'
import clientKeys from '@/lib/i18n/admin-client-keys.json'
import { ShortCodeFieldView } from '@/components/admin/short-code/ShortCodeFieldView'
import { ShortCodeListView } from '@/components/admin/short-code/ShortCodeListView'

// Oberfläche der Kürzel (Issue #421)
const render = (node: ReactElement) => renderPlain(withAdminText(node))
const noop = () => {}
const at = (seconds: number) => new Date(Date.UTC(2026, 11, 29, 13, 0, seconds)).toISOString()
const entry = (id: number, code: string, action: HistoryEntry['action'], seconds: number, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id, code, action, createdAt: at(seconds), serviceId: 7, serviceName: 'E-Mail Dienst', userName: 'M. Muster', ...extra,
})

test('historyLines: Wechsel wird eine Zeile, Einzelnes bleibt einzeln', () => {
  const entries = [
    entry(4, 'WXYZ', 'assigned', 60),
    entry(3, 'ABCD', 'removed', 60),
    entry(1, 'ABCD', 'assigned', 0),
  ]
  assert.deepEqual(historyLines(entries).map((line) => [line.from, line.to]), [['ABCD', 'WXYZ'], [null, 'ABCD']])
  // Leeren und späteres Vergeben sind zwei Vorgänge
  const apart = [entry(3, 'WXYZ', 'assigned', 60), entry(2, 'ABCD', 'removed', 10)]
  assert.equal(historyLines(apart).length, 2)
})

test('codeOverview: Träger, gelöschter Dienst und Freigabe', () => {
  const entries = [
    entry(5, 'FREE', 'released', 50, { serviceId: null, serviceName: '' }),
    entry(4, 'FREE', 'removed', 40),
    entry(3, 'GONE', 'removed', 30, { serviceId: 9, serviceName: 'Alt' }),
    entry(2, 'ABCD', 'assigned', 20),
  ]
  const result = codeOverview(entries, [{ id: 7, name: 'E-Mail', shortCode: 'ABCD' }])
  assert.deepEqual(result.map((c) => [c.code, c.holder, c.released, c.lastService, c.deleted]), [
    ['ABCD', 'E-Mail', false, 'E-Mail Dienst', false],
    ['FREE', null, true, 'E-Mail Dienst', false],
    ['GONE', null, false, 'Alt', true],
  ])
})

const field = { current: 'ABCD', input: 'ABCD', canEdit: true, lines: [], confirming: false, busy: false, error: '', formatTime: (iso: string) => iso, onInput: noop, onRequest: noop, onConfirm: noop, onCancel: noop }

test('Feld ohne Recht: nur Anzeige, kein Knopf', () => {
  const markup = render(<ShortCodeFieldView {...field} canEdit={false} />)
  assert.ok(markup.includes('ABCD'))
  assert.ok(!markup.includes('<button'))
  assert.ok(!markup.includes('<input'))
})

test('Feld mit Recht: Eingabe, Knopf und bei Rückfrage der Warnhinweis', () => {
  const markup = render(<ShortCodeFieldView {...field} input="WXYZ" />)
  assert.ok(markup.includes('<input'))
  assert.ok(markup.includes('Kürzel speichern'))
  assert.ok(!markup.includes('Externe Systeme'))
  assert.ok(render(<ShortCodeFieldView {...field} input="WXYZ" confirming />).includes('Externe Systeme'))
})

test('Feld: Verlauf mit Person und altem und neuem Kürzel', () => {
  const lines = historyLines([entry(4, 'WXYZ', 'assigned', 60), entry(3, 'ABCD', 'removed', 60)])
  const markup = render(<ShortCodeFieldView {...field} lines={lines} />)
  assert.ok(markup.includes('M. Muster'))
  assert.ok(markup.includes('ABCD → WXYZ'))
})

const code = { code: 'ABCD', holder: null, released: false, lastService: 'Alt', deleted: true, lines: [] }
const list = { codes: [code], open: null, confirmation: '', busy: false, error: '', formatTime: (iso: string) => iso, onOpen: noop, onConfirmation: noop, onRelease: noop, onCancel: noop }

test('Liste: Freigeben nur ohne Träger und ohne frühere Freigabe', () => {
  assert.ok(render(<ShortCodeListView {...list} />).includes('Freigeben'))
  for (const other of [{ ...code, holder: 'E-Mail' }, { ...code, released: true }]) {
    assert.ok(!render(<ShortCodeListView {...list} codes={[other]} />).includes('<button'))
  }
})

test('Liste: Bestätigen ist gesperrt, bis das Kürzel eingetippt ist', () => {
  const locked = render(<ShortCodeListView {...list} open="ABCD" confirmation="ABC" />)
  assert.match(locked, /<button[^>]*disabled=""[^>]*data-testid="short-code-release-confirm"/)
  assert.ok(locked.includes('Externe Systeme'))
  const ready = render(<ShortCodeListView {...list} open="ABCD" confirmation="ABCD" />)
  assert.doesNotMatch(ready, /<button[^>]*disabled=""[^>]*data-testid="short-code-release-confirm"/)
})

test('Liste: je Kürzel „Vergeben“ und „Entfernt“, nie ein „(leer)“ für ein ersetztes Kürzel', () => {
  const [item] = codeOverview([entry(2, 'MIAL', 'removed', 60), entry(1, 'MIAL', 'assigned', 0)], [])
  const markup = render(<ShortCodeListView {...list} codes={[item]} />)
  assert.ok(markup.includes('Entfernt'))
  assert.ok(markup.includes('Vergeben'))
  assert.ok(!markup.includes('(leer)'))
})

test('Liste: die Wörter des Verlaufs werden an den Browser ausgeliefert', () => {
  const keys = JSON.stringify(clientKeys)
  for (const key of ['Assigned', 'Removed', 'Released']) assert.ok(keys.includes(`"${key}"`), key)
})
