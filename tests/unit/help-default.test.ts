import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseManifest } from '@/lib/help/manifest'
import { renderMarkdown, splitFaq } from '@/lib/help/render'

/** Issue #366: Die Standardhilfe liegt im öffentlichen Fork. Sie ist neutral und für beide Sprachen gleich aufgebaut. */
const root = join(process.cwd(), 'help')
const load = (lang: string) => {
  const raw = JSON.parse(readFileSync(join(root, lang, 'index.json'), 'utf8'))
  return parseManifest(raw)
}

test('Standardhilfe: vier Seiten je Sprache, ohne Warnung, jede Datei vorhanden', () => {
  for (const lang of ['de', 'en']) {
    const { pages, warnings } = load(lang)
    assert.deepEqual(warnings, [], lang)
    assert.deepEqual(pages.map((p) => p.id), ['lesen', 'faq', 'grundlagen', 'konten'], lang)
    for (const page of pages) assert.ok(existsSync(join(root, lang, page.file)), `${lang}/${page.file}`)
  }
})

test('Standardhilfe: Zielgruppen, Recht und FAQ je Sprache gleich', () => {
  const shape = (lang: string) => load(lang).pages.map((p) => [p.id, p.audience, p.right ?? null, p.kind])
  assert.deepEqual(shape('de'), shape('en'))
  assert.deepEqual(shape('de'), [
    ['lesen', 'public', null, 'page'],
    ['faq', 'public', null, 'faq'],
    ['grundlagen', 'admin', null, 'page'],
    ['konten', 'admin', 'users.manage', 'page'],
  ])
})

test('Standardhilfe: die FAQ hat je Sprache mindestens zwei Fragen mit Antwort, alle Seiten lassen sich rendern', () => {
  for (const lang of ['de', 'en']) {
    const faqFile = load(lang).pages.find((p) => p.kind === 'faq')!.file
    const faq = splitFaq(readFileSync(join(root, lang, faqFile), 'utf8'))
    assert.ok(faq.length >= 2, lang)
    for (const item of faq) assert.ok(item.answerMd.length > 0, `${lang}: ${item.question}`)
    for (const page of load(lang).pages) {
      const html = renderMarkdown(readFileSync(join(root, lang, page.file), 'utf8'), { assetUrl: (f) => f })
      assert.ok(html.length > 0, `${lang}/${page.file}`)
    }
  }
})

test('Standardhilfe enthält keine Hostnamen, Mailadressen oder Pfade (generische Muster, keine Namensliste)', () => {
  // Echte interne Namen stehen nie in diesem öffentlichen Repo, auch nicht in einer Prüfliste. Die Namensprüfung läuft beim Betreiber.
  const host = /\b[a-z0-9-]+(\.[a-z0-9-]+)*\.(de|nrw|net|com|org|io|eu|local|intra)\b/gi
  const allowed = new Set(['example.org', 'example.com'])
  const forbidden = [/@[^\s]+\.[a-z]{2,}/i, /\/home\//, /\/Users\//, /[A-Za-z]:\\/]
  for (const lang of ['de', 'en']) {
    for (const file of [...load(lang).pages.map((p) => p.file), 'index.json']) {
      const text = readFileSync(join(root, lang, file), 'utf8')
      for (const found of text.match(host) ?? []) assert.ok(allowed.has(found.toLowerCase()), `${lang}/${file}: ${found}`)
      for (const pattern of forbidden) assert.ok(!pattern.test(text), `${lang}/${file}: ${pattern}`)
    }
  }
})
