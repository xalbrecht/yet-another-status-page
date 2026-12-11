import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_MATRIX } from '@/lib/rights'
import { loadHelpIndex, type Viewer } from '@/lib/help/store'
import { loadAsset } from '@/lib/help/serve'

/** Issue #366, Befund 4 des Abschluss-Reviews: Der Erfolgsweg der Bildroute (Markdown-Bild bis fertige Antwort) war nie durchlaufen. */
const anon: Viewer = { kind: 'anon' }
const admin: Viewer = { kind: 'user', user: { roles: ['admin'] }, matrix: DEFAULT_MATRIX }

test('ein eingebundenes Bild, auch mit Leerzeichen im Namen, wird mit Typ, Sicherheitsköpfen und Inhalt geliefert', async () => {
  const root = mkdtempSync(join(tmpdir(), 'help-'))
  try {
    mkdirSync(join(root, 'de/bilder'), { recursive: true })
    writeFileSync(join(root, 'de/index.json'), JSON.stringify({ version: 1, pages: [
      { id: 'lesen', file: 'lesen.md', title: 'Lesen', audience: 'public' },
      { id: 'grundlagen', file: 'grundlagen.md', title: 'Grundlagen', audience: 'admin' },
    ] }))
    writeFileSync(join(root, 'de/lesen.md'), '![Legende](bilder/mit%20leerzeichen.png)')
    writeFileSync(join(root, 'de/grundlagen.md'), '![Intern](bilder/intern.svg)')
    writeFileSync(join(root, 'de/bilder/mit leerzeichen.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    writeFileSync(join(root, 'de/bilder/intern.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
    const index = await loadHelpIndex('de', root, null)

    const open = await loadAsset(index, 'lesen', 'bilder/mit leerzeichen.png', anon)
    assert.deepEqual([...(open?.body ?? [])], [0x89, 0x50, 0x4e, 0x47])
    assert.equal(open?.headers['Content-Type'], 'image/png')
    assert.equal(open?.headers['X-Content-Type-Options'], 'nosniff')
    assert.match(open?.headers['Cache-Control'] ?? '', /public/)

    // Admin-Bild: anonym nichts, auch nicht über die öffentliche Seite; mit Konto privat und ohne Zwischenspeicher
    assert.equal(await loadAsset(index, 'grundlagen', 'bilder/intern.svg', anon), null)
    assert.equal(await loadAsset(index, 'lesen', 'bilder/intern.svg', anon), null)
    const internal = await loadAsset(index, 'grundlagen', 'bilder/intern.svg', admin)
    assert.equal(internal?.headers['Cache-Control'], 'private, no-store')
    assert.match(internal?.headers['Content-Security-Policy'] ?? '', /sandbox/)

    // fremde Endung und nicht eingebundene Datei
    assert.equal(await loadAsset(index, 'lesen', 'lesen.md', anon), null)
    assert.equal(await loadAsset(index, 'lesen', 'bilder/anderes.png', anon), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
