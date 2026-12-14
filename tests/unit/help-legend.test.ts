import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_MATRIX } from '@/lib/rights'
import { hasLegendMarker, removeLegend } from '@/lib/help/legend'
import { hasContactMarker } from '@/lib/help/contacts'
import { plainText, renderMarkdown, renderMarkdownParts } from '@/lib/help/render'
import { buildSearchIndex, loadHelpIndex, readPage, type Viewer } from '@/lib/help/store'

/** Issue #389: Die Markierung `<!-- legende -->` zeigt auf einer Seite der Hilfe die Legende der Störungsstufen. */
const options = { assetUrl: (file: string) => `/asset/${file}` }
const anon: Viewer = { kind: 'anon' }
const account: Viewer = { kind: 'user', user: { roles: ['servicedesk'] }, matrix: DEFAULT_MATRIX }

test('Markierung allein in der Zeile wird erkannt, auch mit Leerzeichen im Kommentar und bis zu drei davor', () => {
  assert.equal(hasLegendMarker('Text\n\n<!-- legende -->\n\nMehr'), true)
  assert.equal(hasLegendMarker('<!--legende-->'), true)
  assert.equal(hasLegendMarker('   <!--   legende   -->  '), true)
})

test('Markierung wirkt nicht in Codeblock, Textzeile und mit vier Leerzeichen davor', () => {
  assert.equal(hasLegendMarker('```\n<!-- legende -->\n```'), false)
  assert.equal(hasLegendMarker('~~~md\n<!-- legende -->\n~~~'), false)
  assert.equal(hasLegendMarker('Text <!-- legende --> Text'), false)
  assert.equal(hasLegendMarker('    <!-- legende -->'), false)
  assert.equal(hasLegendMarker('<!-- kontakte -->'), false)
})

test('removeLegend entfernt die Zeile und lässt den übrigen Text und Codeblöcke unberührt', () => {
  assert.equal(removeLegend('A\n\n<!-- legende -->\n\nB'), 'A\n\nB')
  assert.equal(removeLegend('A\n\n<!-- legende -->'), 'A\n')
  const code = '```\n<!-- legende -->\n```\n\n\n\nText'
  assert.equal(removeLegend(code), code)
  assert.equal(removeLegend('Kein Marker'), 'Kein Marker')
})

test('renderMarkdownParts teilt an der Markierung, ohne dass Kommentar oder Platzhalter im Text bleiben', () => {
  const parts = renderMarkdownParts('Vorher\n\n<!-- legende -->\n\nNachher', options)
  assert.equal(parts.length, 2)
  assert.ok(parts[0].includes('Vorher') && !parts[0].includes('Nachher'))
  assert.ok(parts[1].includes('Nachher') && !parts[1].includes('Vorher'))
  const all = parts.join('')
  assert.ok(!all.includes('legende') && !/YASP\w*LEGEND/i.test(all) && !all.includes('&lt;!--'))
})

test('renderMarkdownParts: mehrere Markierungen ergeben mehrere Schnitte', () => {
  const parts = renderMarkdownParts('A\n\n<!-- legende -->\n\nB\n\n<!-- legende -->\n\nC', options)
  assert.equal(parts.length, 3)
  assert.deepEqual(parts.map((part) => /[ABC]/.exec(part)?.[0]), ['A', 'B', 'C'])
})

test('renderMarkdownParts: ohne Markierung ein Teil, gleich renderMarkdown', () => {
  const md = '# Titel\n\nText mit [Link](https://example.org/)\n'
  assert.deepEqual(renderMarkdownParts(md, options), [renderMarkdown(md, options)])
})

test('renderMarkdownParts: Markierung im Codeblock bleibt Text, in der Textzeile auch', () => {
  assert.equal(renderMarkdownParts('```\n<!-- legende -->\n```', options).length, 1)
  const inline = renderMarkdownParts('Text <!-- legende --> Text', options)
  assert.equal(inline.length, 1)
  assert.ok(inline[0].includes('&lt;!-- legende --&gt;'))
})

test('renderMarkdownParts: Markierung ohne Leerzeilen und mitten in einer Liste trennt sauber', () => {
  assert.equal(renderMarkdownParts('A\n<!-- legende -->\nB', options).length, 2)
  const list = renderMarkdownParts('- a\n- b\n<!-- legende -->\n- c', options)
  assert.equal(list.length, 2)
  assert.ok(!/YASP\w*LEGEND/i.test(list.join('')))
})

test('renderMarkdownParts: Überschriften-Kennungen bleiben über die Teile eindeutig', () => {
  const parts = renderMarkdownParts('## Stufen\n\n<!-- legende -->\n\n## Stufen', options)
  assert.ok(parts[0].includes('id="stufen"'))
  assert.ok(parts[1].includes('id="stufen-1"'))
})

test('Text des Autors gleich dem alten Platzhalter bleibt unverändert und verändert kein Linkziel (Review)', () => {
  const link = renderMarkdownParts('[x](/YASPHELPLEGENDTOKEN/evil.example/p)', options).join('')
  assert.ok(!link.includes('href="//evil.example'), link)
  assert.ok(link.includes('YASPHELPLEGENDTOKEN'))
  assert.ok(renderMarkdownParts('Wort YASPHELPLEGENDTOKEN mitten', options)[0].includes('Wort YASPHELPLEGENDTOKEN mitten'))
  assert.equal(renderMarkdownParts('YASPHELPLEGENDTOKEN', options).length, 1)
})

test('CRLF-Dateien: die Markierung in einem Codeblock bleibt Code, außerhalb wirkt sie (Legende und Kontakte, Review)', () => {
  assert.equal(hasLegendMarker('```\r\n<!-- legende -->\r\n```\r\nB'), false)
  assert.equal(hasContactMarker('```\r\n<!-- kontakte -->\r\n```\r\nB'), false)
  assert.equal(renderMarkdownParts('```\r\n<!-- legende -->\r\n```\r\nB', options).length, 1)
  assert.equal(renderMarkdownParts('A\r\n\r\n<!-- legende -->\r\n\r\nB', options).length, 2)
})

test('Nicht erkannt bleibt die Markierung Text: im Zitat und in Großschreibung (wie bei den Kontakten)', () => {
  assert.equal(renderMarkdownParts('> Zitat\n> <!-- legende -->', options).length, 1)
  assert.equal(renderMarkdownParts('<!-- LEGENDE -->', options).length, 1)
})

test('Tabelle und Setext-Überschrift vor und nach der Markierung bleiben heil', () => {
  const table = renderMarkdownParts('| a | b |\n|---|---|\n| 1 | 2 |\n\n<!-- legende -->\n\n| c |\n|---|\n| 3 |', options)
  assert.equal(table.length, 2)
  assert.ok(table[0].includes('<table>') && table[1].includes('<table>'))
  const setext = renderMarkdownParts('Titel\n=====\n\n<!-- legende -->\nText', options)
  assert.equal(setext.length, 2)
  assert.ok(setext[0].includes('<h1') && setext[1].includes('Text'))
})

test('plainText ignoriert die Markierung', () => {
  assert.equal(plainText('A\n\n<!-- legende -->\n\nB'), 'A B')
})

async function withRoot<T>(run: (root: string) => Promise<T>): Promise<T> {
  const root = mkdtempSync(join(tmpdir(), 'help-legend-'))
  mkdirSync(join(root, 'de'))
  writeFileSync(
    join(root, 'de/index.json'),
    JSON.stringify({
      version: 1,
      pages: [
        { id: 'lesen', file: 'lesen.md', title: 'Lesen', audience: 'public' },
        { id: 'faq', file: 'faq.md', title: 'Fragen', audience: 'public', kind: 'faq' },
        { id: 'grundlagen', file: 'grundlagen.md', title: 'Grundlagen', audience: 'admin' },
      ],
    }),
  )
  writeFileSync(join(root, 'de/lesen.md'), 'Ein Text\n\n<!-- legende -->\n\nSchluss')
  writeFileSync(join(root, 'de/faq.md'), 'Einleitung\n\n## Frage eins\n\nAntwort\n\n<!-- legende -->\n')
  writeFileSync(join(root, 'de/grundlagen.md'), 'Admin-Text\n\n<!-- legende -->\n')
  try {
    return await run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('readPage: eine FAQ-Seite behält die Markierung nicht, eine normale Seite schon (der Schnitt folgt beim Rendern)', async () => {
  await withRoot(async (root) => {
    const index = await loadHelpIndex('de', root)
    const faq = await readPage(index, 'faq', 'public', anon)
    assert.ok(faq && !faq.markdown.includes('legende'))
    const page = await readPage(index, 'lesen', 'public', anon)
    assert.ok(page?.markdown.includes('<!-- legende -->'))
  })
})

test('Suchliste enthält weder Markierung noch Platzhalter, für Besucher und Konten', async () => {
  await withRoot(async (root) => {
    const index = await loadHelpIndex('de', root)
    for (const [audience, viewer] of [['public', anon], ['admin', account]] as const) {
      const entries = await buildSearchIndex(index, audience, viewer)
      assert.ok(entries && entries.length > 0)
      for (const entry of entries) assert.ok(!entry.text.toLowerCase().includes('legende'), `${entry.id}: ${entry.text}`)
    }
  })
})
