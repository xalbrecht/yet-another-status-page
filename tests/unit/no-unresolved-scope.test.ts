import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

// Bereiche (Issue #328): Ein Aufruf einer Bereichsprüfung ohne die aufgelöste Karte der Bereiche (`areas`) ergäbe stillschweigend
// „keine Gruppen“. Jede Aufrufstelle außerhalb der Dateien, die die Funktionen definieren, muss `areas` übergeben.
const ROOT = join(process.cwd(), 'src')
const DEFINING = new Set(['src/lib/rights.ts', 'src/lib/roles.ts'])
const CALLS = /\b(scopeOf|scopeAllowsRight|groupScope|scopeAllows|mayChangeAccount|reportScopeOf|wizardAccess)\(/

/** Aufrufstellen, die die Karte bewusst nicht brauchen (mit Grund). Schlüssel: `Datei:Funktion`. */
const EXCEPTIONS: Record<string, string> = {
  'src/components/admin/incident-wizard/NewWithTemplateButton.tsx:wizardAccess': 'Client-Komponente, liest nur `kinds` (Rechte), nie den Gruppenbereich',
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

test('jede Bereichsprüfung bekommt die Karte der Bereiche', () => {
  const missing: string[] = []
  for (const path of sourceFiles(ROOT)) {
    const rel = relative(process.cwd(), path)
    if (DEFINING.has(rel)) continue
    readFileSync(path, 'utf8')
      .split('\n')
      .forEach((line, index) => {
        const match = CALLS.exec(line)
        if (!match || /^\s*(export\s+)?(async\s+)?(function|const)\s/.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) return
        if (/\b(areas|areasFor|getAreaMap)\b/.test(line) || `${rel}:${match[1]}` in EXCEPTIONS) return
        missing.push(`${rel}:${index + 1}: ${match[1]}( ohne areas`)
      })
  }
  assert.deepEqual(missing, [])
})

test('die Ausnahmeliste nennt nur vorhandene Dateien mit dem Aufruf', () => {
  for (const key of Object.keys(EXCEPTIONS)) {
    const [file, name] = key.split(':')
    assert.ok(readFileSync(join(process.cwd(), file), 'utf8').includes(`${name}(`), key)
  }
})
