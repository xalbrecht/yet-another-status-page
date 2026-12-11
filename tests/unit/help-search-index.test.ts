import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_MATRIX } from '@/lib/rights'
import { buildSearchIndex, loadHelpIndex, type Viewer } from '@/lib/help/store'

/** Issue #366: Die Suchliste geht an den Browser. Sie darf nur Texte enthalten, die der Betrachter auch als Seite lesen darf. */
const anon: Viewer = { kind: 'anon' }
const user = (roles: string[]): Viewer => ({ kind: 'user', user: { roles }, matrix: DEFAULT_MATRIX })

async function withRoot<T>(run: (root: string) => Promise<T>): Promise<T> {
  const root = mkdtempSync(join(tmpdir(), 'help-'))
  mkdirSync(join(root, 'de'))
  writeFileSync(join(root, 'de/index.json'), JSON.stringify({ version: 1, pages: [
    { id: 'lesen', file: 'lesen.md', title: 'Lesen', audience: 'public' },
    { id: 'grundlagen', file: 'grundlagen.md', title: 'Grundlagen', audience: 'admin' },
    { id: 'konten', file: 'konten.md', title: 'Konten', audience: 'admin', right: 'users.manage' },
  ] }))
  writeFileSync(join(root, 'de/lesen.md'), 'Ein **öffentlicher** Text')
  writeFileSync(join(root, 'de/grundlagen.md'), 'Grundlagen für alle Konten')
  writeFileSync(join(root, 'de/konten.md'), 'Streng geheimer Kontentext')
  try {
    return await run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('öffentliche Suchliste: nur öffentliche Seiten, Klartext ohne Auszeichnung', async () => {
  await withRoot(async (root) => {
    const entries = await buildSearchIndex(await loadHelpIndex('de', root), 'public', anon)
    assert.deepEqual(entries, [{ id: 'lesen', title: 'Lesen', text: 'Ein öffentlicher Text' }])
  })
})

test('Admin-Suchliste ohne Anmeldung ist null (die Route antwortet 401)', async () => {
  await withRoot(async (root) => {
    assert.equal(await buildSearchIndex(await loadHelpIndex('de', root), 'admin', anon), null)
    assert.equal(await buildSearchIndex(await loadHelpIndex('de', root), 'admin', user([])), null)
  })
})

test('Admin-Suchliste enthält nur Seiten, die das Konto sehen darf', async () => {
  await withRoot(async (root) => {
    const index = await loadHelpIndex('de', root)
    const servicedesk = await buildSearchIndex(index, 'admin', user(['servicedesk']))
    assert.deepEqual(servicedesk?.map((e) => e.id), ['grundlagen'])
    assert.ok(!JSON.stringify(servicedesk).includes('geheim'))
    const admin = await buildSearchIndex(index, 'admin', user(['admin']))
    assert.deepEqual(admin?.map((e) => e.id), ['grundlagen', 'konten'])
  })
})

/** Issue #372: Die Suchliste liest eine Seite nur neu, wenn sich die Datei geändert hat (Zeitstempel oder Größe). */
test('Suchliste liest unveränderte Dateien nicht neu und erkennt geänderte', async () => {
  await withRoot(async (root) => {
    const file = join(root, 'de/lesen.md')
    const index = await loadHelpIndex('de', root)
    const atime = new Date('2026-01-01T00:00:00Z')
    const mtime = new Date('2026-01-02T00:00:00Z')
    utimesSync(file, atime, mtime)
    assert.equal((await buildSearchIndex(index, 'public', anon))?.[0].text, 'Ein öffentlicher Text')
    // Gleiche Größe und gleicher Zeitstempel: Die Datei gilt als unverändert, der Text kommt aus dem Zwischenspeicher.
    writeFileSync(file, 'Ein anderer Text..........')
    assert.equal(statSync(file).size, 26)
    utimesSync(file, atime, mtime)
    assert.equal((await buildSearchIndex(index, 'public', anon))?.[0].text, 'Ein öffentlicher Text')
    // Neuer Zeitstempel: Die Seite wird neu gelesen.
    utimesSync(file, atime, new Date(mtime.getTime() + 5000))
    assert.equal((await buildSearchIndex(index, 'public', anon))?.[0].text, 'Ein anderer Text..........')
  })
})
