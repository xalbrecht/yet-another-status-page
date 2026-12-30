import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

// Zugriffsprüfungen laufen über den Rechtekatalog (Issue #314, Stufe 1). Feste Rollenlisten im Code sind verboten.
// Erlaubt ist nur die Abkürzung „Admin hat immer alles“ (`hasRole(x, 'admin')`) in den Dateien, die den Katalog selbst tragen,
// und die Prüfungen, die fest am Admin hängen.
const ROOT = join(process.cwd(), 'src')

const ADMIN_SHORTCUT_FILES: Record<string, string> = {
  'src/lib/roles.ts': 'Rollenbausteine',
  'src/lib/rights.ts': 'Katalog: Admin hat alle Rechte',
  'src/lib/assignment-guard.ts': 'Bereichsadmin: Admin ändert Zuweisungen ohne Einschränkung',
  'src/lib/access.ts': 'Zugriffshelfer: Admin umgeht die Bereichsprüfung, adminOnlyField für Rollen- und Gruppenfelder',
  'src/lib/affected-services.ts': 'Dienstauswahl: Admin sieht alle Dienste',
  'src/collections/Users.ts': 'Schutz des letzten Admins und der Admin-Konten',
  'src/collections/Roles.ts': 'Rollen definiert nur der Admin',
  'src/collections/Areas.ts': 'Bereiche pflegt nur der Admin',
  'src/components/admin/short-code/index.tsx': 'Liste der Kürzel mit Freigabe: nur Admin',
  'src/collections/ShortCodeEntries.ts': 'Protokoll der Kürzel liest nur der Admin',
  'src/lib/short-code-store.ts': 'Ein gesperrtes Kürzel gibt nur der Admin frei',
  'src/app/api/short-codes/history/route.ts': 'Verlauf eines Kürzels über alle Dienste nur für Admin',
  'src/components/admin/roles/index.tsx': 'Dialog „Rollen und Rechte“: nur Admin',
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

const files = sourceFiles(ROOT).map((path) => ({ rel: relative(process.cwd(), path), text: readFileSync(path, 'utf8') }))

test('keine Hilfen mit festen Rollenlisten mehr', () => {
  const found = files
    .filter(({ rel }) => rel !== 'src/lib/roles.ts') // dort stehen die Definitionen
    .flatMap(({ rel, text }) =>
    [/\brolesAccess\(/, /\brolesFieldAccess\(/, /\brequireRoles\(/, /\bhasAnyRole\([^)]*\[/].filter((re) => re.test(text)).map((re) => `${rel}: ${re}`),
  )
  assert.deepEqual(found, [])
})

test('hasRole(…, Rolle) nur mit „admin“ und nur in den erlaubten Dateien', () => {
  const found = files.flatMap(({ rel, text }) => {
    const calls = [...text.matchAll(/\bhasRole\(([^)]*)\)/g)].map((m) => m[1])
    const others = calls.filter((args) => !/'admin'|\bROLE_ADMIN\b/.test(args) && !/\brole\b/.test(args))
    const notAllowed = calls.length > 0 && !(rel in ADMIN_SHORTCUT_FILES)
    return [...others.map((args) => `${rel}: hasRole(${args})`), ...(notAllowed ? [`${rel}: hasRole nicht erlaubt`] : [])]
  })
  assert.deepEqual(found, [])
})

test('die Ausnahmeliste nennt nur vorhandene Dateien', () => {
  const rels = new Set(files.map((f) => f.rel))
  assert.deepEqual(Object.keys(ADMIN_SHORTCUT_FILES).filter((rel) => !rels.has(rel)), [])
})
