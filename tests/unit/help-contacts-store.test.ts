import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_MATRIX } from '@/lib/rights'
import { hasContactMarker, type ContactContext } from '@/lib/help/contacts'
import { buildSearchIndex, loadHelpIndex, readPage, type Viewer } from '@/lib/help/store'

/** Issue #384: Kontakte erscheinen in Seite und Suchliste nur für Betrachter, die sie sehen dürfen. */
const anon: Viewer = { kind: 'anon' }
const account: Viewer = { kind: 'user', user: { roles: ['servicedesk'] }, matrix: DEFAULT_MATRIX }
const ctx: ContactContext = {
  labels: { heading: 'Ansprechstellen', email: 'E-Mail', phone: 'Telefon', internal: 'intern' },
  contacts: [
    { label: 'Fragen zur Statusseite', name: 'Servicedesk Beispiel', visibility: 'public' },
    { label: 'Pflege', name: 'Max Mustermann', visibility: 'internal' },
  ],
}

async function withRoot<T>(run: (root: string) => Promise<T>): Promise<T> {
  const root = mkdtempSync(join(tmpdir(), 'help-contacts-'))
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
  writeFileSync(join(root, 'de/lesen.md'), 'Ein Text\n\n<!-- kontakte -->\n\nSchluss')
  writeFileSync(join(root, 'de/faq.md'), 'Einleitung\n\n## Frage eins\n\nAntwort\n\n<!-- kontakte -->\n')
  writeFileSync(join(root, 'de/grundlagen.md'), 'Admin-Text\n\n<!-- kontakte -->\n')
  try {
    return await run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('readPage: Besucher bekommen öffentliche Kontakte, Konten auch interne', async () => {
  await withRoot(async (root) => {
    const index = await loadHelpIndex('de', root)
    const visitor = await readPage(index, 'lesen', 'public', anon, ctx)
    assert.ok(visitor?.markdown.includes('Fragen zur Statusseite'))
    assert.ok(!visitor?.markdown.includes('Mustermann'))
    const member = await readPage(index, 'lesen', 'public', account, ctx)
    assert.ok(member?.markdown.includes('Mustermann'))
    assert.ok(member?.markdown.startsWith('Ein Text'))
    assert.ok(member?.markdown.trimEnd().endsWith('Schluss'))
  })
})

test('readPage ohne Kontext: die Markierung steht nicht als Text auf der Seite', async () => {
  await withRoot(async (root) => {
    const index = await loadHelpIndex('de', root)
    const page = await readPage(index, 'lesen', 'public', anon)
    assert.ok(page && !page.markdown.includes('kontakte') && !page.markdown.includes('<!--'))
  })
})

test('readPage: FAQ-Seiten bekommen nie Kontakte, die Markierung entfällt', async () => {
  await withRoot(async (root) => {
    const faq = await readPage(await loadHelpIndex('de', root), 'faq', 'public', account, ctx)
    assert.ok(faq && !faq.markdown.includes('Ansprechstellen') && !faq.markdown.includes('<!--'))
  })
})

test('readPage: Admin-Seite zeigt das Konto mit Rolle alle Kontakte', async () => {
  await withRoot(async (root) => {
    const page = await readPage(await loadHelpIndex('de', root), 'grundlagen', 'admin', account, ctx)
    assert.ok(page?.markdown.includes('Mustermann') && page.markdown.includes('Servicedesk Beispiel'))
  })
})

test('Suchliste: interne Kontakte erscheinen nur für Konten, auch nach einem Aufruf als Konto', async () => {
  await withRoot(async (root) => {
    const index = await loadHelpIndex('de', root)
    const asAccount = await buildSearchIndex(index, 'public', account, ctx)
    assert.ok(JSON.stringify(asAccount).includes('Mustermann'))
    const asVisitor = await buildSearchIndex(index, 'public', anon, ctx)
    assert.ok(JSON.stringify(asVisitor).includes('Servicedesk Beispiel'))
    assert.ok(!JSON.stringify(asVisitor).includes('Mustermann'))
    const lesen = asVisitor?.find((entry) => entry.id === 'lesen')
    assert.ok(lesen && !lesen.text.includes('kontakte') && lesen.text.startsWith('Ein Text'))
  })
})

test('Suchliste ohne Kontext und FAQ-Seite: kein Text der Markierung, keine Kontakte', async () => {
  await withRoot(async (root) => {
    const entries = await buildSearchIndex(await loadHelpIndex('de', root), 'public', account)
    assert.ok(entries && !JSON.stringify(entries).includes('kontakte'))
    const withCtx = await buildSearchIndex(await loadHelpIndex('de', root), 'public', account, ctx)
    const faq = withCtx?.find((entry) => entry.id === 'faq')
    assert.ok(faq && !faq.text.includes('Mustermann') && !faq.text.includes('kontakte'))
  })
})

test('Standardhilfe: Seite zum Lesen und Grundlagen tragen die Markierung', () => {
  const files = { de: ['lesen.md', 'grundlagen.md'], en: ['read.md', 'basics.md'] }
  for (const [lang, names] of Object.entries(files)) {
    for (const file of names) {
      const path = join(process.cwd(), 'help', lang, file)
      assert.ok(existsSync(path))
      assert.ok(hasContactMarker(readFileSync(path, 'utf8')), `${lang}/${file}`)
    }
  }
})
