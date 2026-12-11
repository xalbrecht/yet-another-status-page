import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_MATRIX } from '@/lib/rights'
import { loadHelpIndex, readPage, resolveAsset, resolvePageAsset, visiblePages, type Viewer } from '@/lib/help/store'

/** Issue #366: Der Hilfeordner kommt vom Betreiber. Fehler darin dürfen nie die Anwendung stoppen und nie eine Seite preisgeben. */
const warn = console.warn
const quiet = <T>(run: () => T): T => {
  console.warn = () => {}
  try {
    return run()
  } finally {
    console.warn = warn
  }
}

function makeRoot(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'help-'))
  for (const [name, content] of Object.entries(files)) {
    const path = join(root, name)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, content)
  }
  return root
}

const index = (...pages: unknown[]) => JSON.stringify({ version: 1, pages })
const anon: Viewer = { kind: 'anon' }
const user = (roles: string[]): Viewer => ({ kind: 'user', user: { roles }, matrix: DEFAULT_MATRIX })

const files = {
  'de/index.json': index(
    { id: 'lesen', file: 'lesen.md', title: 'Lesen', audience: 'public' },
    { id: 'grundlagen', file: 'grundlagen.md', title: 'Grundlagen', audience: 'admin' },
    { id: 'konten', file: 'sub/konten.md', title: 'Konten', audience: 'admin', right: 'users.manage' },
  ),
  'de/lesen.md': '# Lesen',
  'de/grundlagen.md': '# Grundlagen',
  'de/sub/konten.md': '# Konten',
  'de/sub/bild.png': 'PNG',
  'de/geheim.txt': 'nicht für die Hilfe',
}

test('fehlende Sprache fällt auf „de“ zurück, fehlt auch das, ist die Liste leer', async () => {
  const root = makeRoot(files)
  try {
    assert.equal((await loadHelpIndex('fr', root)).language, 'de')
    assert.equal((await loadHelpIndex('de', root)).pages.length, 3)
    const empty = await quiet(() => loadHelpIndex('de', join(root, 'gibt-es-nicht'), null))
    assert.deepEqual(empty.pages, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('kaputtes JSON ergibt eine leere Liste statt eines Fehlers', async () => {
  const root = makeRoot({ 'de/index.json': '{ kaputt' })
  try {
    const loaded = await quiet(() => loadHelpIndex('de', root))
    assert.deepEqual(loaded.pages, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('Seite mit fehlender Datei entfällt, die übrigen bleiben', async () => {
  const root = makeRoot({ ...files, 'de/index.json': index(
    { id: 'lesen', file: 'lesen.md', title: 'Lesen', audience: 'public' },
    { id: 'weg', file: 'weg.md', title: 'Weg', audience: 'public' },
  ) })
  try {
    const loaded = await quiet(() => loadHelpIndex('de', root))
    assert.deepEqual(loaded.pages.map((p) => p.id), ['lesen'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('Datei außerhalb des Sprachordners über einen Symlink entfällt', async () => {
  const root = makeRoot({ ...files, 'aussen.md': 'geheim' })
  try {
    symlinkSync(join(root, 'aussen.md'), join(root, 'de/link.md'))
    writeFileSync(join(root, 'de/index.json'), index({ id: 'link', file: 'link.md', title: 'Link', audience: 'public' }))
    const loaded = await quiet(() => loadHelpIndex('de', root))
    assert.deepEqual(loaded.pages, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('geänderte Inhaltsliste wird ohne Neustart neu gelesen', async () => {
  const root = makeRoot(files)
  try {
    assert.equal((await loadHelpIndex('de', root)).pages.length, 3)
    const path = join(root, 'de/index.json')
    writeFileSync(path, index({ id: 'lesen', file: 'lesen.md', title: 'Lesen', audience: 'public' }))
    const later = new Date(Date.now() + 5000)
    utimesSync(path, later, later)
    assert.equal((await loadHelpIndex('de', root)).pages.length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('Sichtbarkeit: anonym nur öffentlich, Konto ohne Rolle keine Admin-Seite, Konto ohne Recht nur Seiten ohne Recht, Admin alles', async () => {
  const root = makeRoot(files)
  try {
    const loaded = await loadHelpIndex('de', root)
    const ids = (audience: 'public' | 'admin', viewer: Viewer) => visiblePages(loaded, audience, viewer).map((p) => p.id)
    assert.deepEqual(ids('public', anon), ['lesen'])
    assert.deepEqual(ids('admin', anon), [])
    assert.deepEqual(ids('admin', user([])), [])
    assert.deepEqual(ids('admin', user(['servicedesk'])), ['grundlagen'])
    assert.deepEqual(ids('admin', user(['admin'])), ['grundlagen', 'konten'])
    assert.deepEqual(ids('public', user(['servicedesk'])), ['lesen'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('readPage liefert den Text nur für sichtbare Seiten, sonst null (kein Fehler, keine Unterscheidung)', async () => {
  const root = makeRoot(files)
  try {
    const loaded = await loadHelpIndex('de', root)
    assert.equal((await readPage(loaded, 'lesen', 'public', anon))?.markdown, '# Lesen')
    assert.equal(await readPage(loaded, 'konten', 'admin', anon), null)
    assert.equal(await readPage(loaded, 'konten', 'admin', user(['servicedesk'])), null)
    assert.equal((await readPage(loaded, 'konten', 'admin', user(['admin'])))?.markdown, '# Konten')
    assert.equal(await readPage(loaded, 'gibt-es-nicht', 'public', anon), null)
    assert.equal(await readPage(loaded, 'lesen', 'admin', user(['admin'])), null, 'falsche Zielgruppe')
    assert.equal(await readPage(loaded, '../index', 'public', anon), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('resolveAsset bleibt im Ordner der Seite: „..“, Kodierung, absolute Pfade und Symlinks ergeben null', async () => {
  const root = makeRoot({ ...files, 'aussen.png': 'x' })
  try {
    symlinkSync(join(root, 'aussen.png'), join(root, 'de/sub/link.png'))
    const loaded = await loadHelpIndex('de', root)
    const konten = loaded.pages.find((p) => p.id === 'konten')!
    assert.ok((await resolveAsset(loaded, konten, 'bild.png'))?.endsWith('de/sub/bild.png'))
    for (const file of ['../index.json', '../geheim.txt', '%2e%2e/geheim.txt', '/etc/passwd', 'link.png', 'gibt-es-nicht.png', 'a\0b.png', '']) {
      assert.equal(await resolveAsset(loaded, konten, file), null, JSON.stringify(file))
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** Befund der Sicherheitsprüfung zu Issue #366: Eine Seite im Wurzelordner der Sprache darf nicht jedes Bild darunter abrufen. */
test('resolvePageAsset liefert nur Bilder, die der Text der Seite einbindet, und nur für sichtbare Seiten', async () => {
  const root = makeRoot({
    'de/index.json': index(
      { id: 'lesen', file: 'lesen.md', title: 'Lesen', audience: 'public' },
      { id: 'grundlagen', file: 'grundlagen.md', title: 'Grundlagen', audience: 'admin' },
      { id: 'konten', file: 'konten.md', title: 'Konten', audience: 'admin', right: 'users.manage' },
    ),
    'de/lesen.md': '![Offen](bilder/offen.png)',
    'de/grundlagen.md': '![Alle Konten](./bilder/grundlagen.png)',
    'de/konten.md': '![Nur Konten](bilder/konten.png)\n\n![Offen](bilder/offen.png)',
    'de/bilder/offen.png': 'P1',
    'de/bilder/grundlagen.png': 'P2',
    'de/bilder/konten.png': 'P3',
  })
  try {
    const loaded = await loadHelpIndex('de', root)
    const ok = async (id: string, file: string, viewer: Viewer) => (await resolvePageAsset(loaded, id, file, viewer)) !== null
    // öffentliche Seite: nur ihr eigenes Bild, nicht die Bilder der Admin-Seiten im selben Ordner
    assert.equal(await ok('lesen', 'bilder/offen.png', anon), true)
    assert.equal(await ok('lesen', 'bilder/konten.png', anon), false)
    assert.equal(await ok('lesen', 'bilder/grundlagen.png', anon), false)
    // Admin-Seiten: anonym nie, mit Rolle nur das eigene Bild, mit Recht auch die Bilder der Seite mit Recht
    assert.equal(await ok('grundlagen', 'bilder/grundlagen.png', anon), false)
    assert.equal(await ok('grundlagen', 'bilder/grundlagen.png', user(['servicedesk'])), true)
    assert.equal(await ok('grundlagen', 'bilder/konten.png', user(['servicedesk'])), false)
    assert.equal(await ok('konten', 'bilder/konten.png', user(['servicedesk'])), false)
    assert.equal(await ok('konten', 'bilder/konten.png', user(['admin'])), true)
    assert.equal(await ok('gibt-es-nicht', 'bilder/offen.png', anon), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/** Befund 2 des Abschluss-Reviews: Ein falscher HELP_DIR darf die Hilfe nicht stillschweigend abschalten. */
test('fehlt der Hilfeordner, gilt die Standardhilfe, und der Betreiber sieht eine Warnung (je Ordner einmal)', async () => {
  const fallback = makeRoot(files)
  const lost = join(tmpdir(), `help-gibt-es-nicht-${Date.now()}`)
  const messages: string[] = []
  console.warn = (message: string) => void messages.push(String(message))
  try {
    const first = await loadHelpIndex('de', lost, fallback)
    const second = await loadHelpIndex('de', lost, fallback)
    assert.deepEqual(first.pages.map((p) => p.id), ['lesen', 'grundlagen', 'konten'])
    assert.equal(second.pages.length, 3)
    const hits = messages.filter((m) => m.includes(lost))
    assert.equal(hits.length, 1, messages.join('\n'))
  } finally {
    console.warn = warn
    rmSync(fallback, { recursive: true, force: true })
  }
})

/** Befund 3: Eine Datei, die erst nach der Inhaltsliste auf das Volume kommt, erscheint ohne Neustart und ohne neue Inhaltsliste. */
test('eine nachgelieferte Seitendatei erscheint nach kurzer Zeit, ohne dass sich index.json ändert', async () => {
  const root = makeRoot({ ...files, 'de/index.json': index(
    { id: 'lesen', file: 'lesen.md', title: 'Lesen', audience: 'public' },
    { id: 'spaet', file: 'spaet.md', title: 'Spät', audience: 'public' },
  ) })
  try {
    const t0 = Date.now()
    const before = await quiet(() => loadHelpIndex('de', root, null, t0))
    assert.deepEqual(before.pages.map((p) => p.id), ['lesen'])
    writeFileSync(join(root, 'de/spaet.md'), '# Spät')
    const soon = await quiet(() => loadHelpIndex('de', root, null, t0 + 1000))
    assert.deepEqual(soon.pages.map((p) => p.id), ['lesen'], 'innerhalb der Frist bleibt der Stand')
    const later = await quiet(() => loadHelpIndex('de', root, null, t0 + 30_000))
    assert.deepEqual(later.pages.map((p) => p.id), ['lesen', 'spaet'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
