import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseManifest } from '@/lib/help/manifest'

/** Issue #366: Die Inhaltsliste des Hilfeordners kommt von außen. Ungültige Einträge entfallen mit einer Warnung, nie mit einem Fehler. */
const page = (over: Record<string, unknown> = {}) => ({ id: 'abo', file: 'abo.md', title: 'Abonnieren', audience: 'public', ...over })
const manifest = (...pages: unknown[]) => ({ version: 1, pages })

test('gültige Liste ergibt alle Seiten in der Reihenfolge der Datei, die Art ist ohne Angabe „page“', () => {
  const { pages, warnings } = parseManifest(
    manifest(page(), page({ id: 'faq', file: 'faq.md', kind: 'faq' }), page({ id: 'konten', file: 'sub/konten.md', audience: 'admin', right: 'users.manage' })),
  )
  assert.deepEqual(warnings, [])
  assert.deepEqual(
    pages.map((p) => [p.id, p.kind, p.audience, p.right]),
    [['abo', 'page', 'public', undefined], ['faq', 'faq', 'public', undefined], ['konten', 'page', 'admin', 'users.manage']],
  )
})

test('Kennung mit Punkten, Schrägstrichen, Großbuchstaben oder Leerzeichen entfällt mit Warnung', () => {
  for (const id of ['../x', 'a/b', 'A b', 'Abo', '', '-x']) {
    const { pages, warnings } = parseManifest(manifest(page({ id })))
    assert.equal(pages.length, 0, `id ${JSON.stringify(id)}`)
    assert.equal(warnings.length, 1, `id ${JSON.stringify(id)}`)
  }
})

test('Dateiname mit „..“, absolutem Pfad oder Gegenschrägstrich entfällt mit Warnung', () => {
  for (const file of ['../x.md', 'a/../../x.md', '/etc/passwd', 'a\\b.md', '', 'a b.md']) {
    const { pages, warnings } = parseManifest(manifest(page({ file })))
    assert.equal(pages.length, 0, `file ${JSON.stringify(file)}`)
    assert.equal(warnings.length, 1, `file ${JSON.stringify(file)}`)
  }
})

test('doppelte Kennung: die zweite Seite entfällt', () => {
  const { pages, warnings } = parseManifest(manifest(page(), page({ file: 'zwei.md', title: 'Zwei' })))
  assert.deepEqual(pages.map((p) => p.title), ['Abonnieren'])
  assert.equal(warnings.length, 1)
})

test('Admin-Seite mit unbekanntem Recht entfällt, öffentliche Seite mit Recht verliert das Recht', () => {
  const unknown = parseManifest(manifest(page({ audience: 'admin', right: 'gibt-es-nicht' })))
  assert.equal(unknown.pages.length, 0)
  assert.equal(unknown.warnings.length, 1)
  const publicWithRight = parseManifest(manifest(page({ right: 'users.manage' })))
  assert.equal(publicWithRight.pages.length, 1)
  assert.equal(publicWithRight.pages[0].right, undefined)
  assert.equal(publicWithRight.warnings.length, 1)
})

test('unbekannte Zielgruppe, unbekannte Art und fehlender Titel entfallen mit Warnung', () => {
  for (const over of [{ audience: 'alle' }, { kind: 'blog' }, { title: '' }, { title: 5 }]) {
    const { pages, warnings } = parseManifest(manifest(page(over)))
    assert.equal(pages.length, 0, JSON.stringify(over))
    assert.equal(warnings.length, 1, JSON.stringify(over))
  }
})

test('Liste ohne pages, mit falscher Version oder kein Objekt ergibt keine Seiten und eine Warnung', () => {
  for (const raw of [null, 'text', 5, [], {}, { version: 1 }, { version: 2, pages: [] }, { version: 1, pages: 'x' }]) {
    const { pages, warnings } = parseManifest(raw)
    assert.deepEqual(pages, [], JSON.stringify(raw))
    assert.equal(warnings.length, 1, JSON.stringify(raw))
  }
})

test('Eintrag, der kein Objekt ist, entfällt mit Warnung, die übrigen bleiben', () => {
  const { pages, warnings } = parseManifest(manifest(null, 'x', page()))
  assert.deepEqual(pages.map((p) => p.id), ['abo'])
  assert.equal(warnings.length, 2)
})
