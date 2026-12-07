import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Jede E2E-Spec bezieht `test` aus `tests/utils/test.ts` (Issue #332). Nur dort wiederholt der Fixture `request` einen
 * Lesezugriff nach einem Verbindungsabbruch. Ein `test` aus `@playwright/test` umgeht das und lässt die Spec gelegentlich
 * ohne Codefehler scheitern.
 */
const dir = path.join(process.cwd(), 'tests/e2e')
const specs = readdirSync(dir).filter((name) => name.endsWith('.spec.ts'))

test('es gibt Specs zu prüfen', () => {
  assert.ok(specs.length > 0)
})

for (const spec of specs) {
  test(`${spec} bezieht test aus utils/test`, () => {
    const source = readFileSync(path.join(dir, spec), 'utf-8')
    const fromPlaywright = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@playwright\/test'/g)]
      .flatMap((match) => match[1].split(',').map((name) => name.trim()))
      .filter((name) => name === 'test')
    assert.deepEqual(fromPlaywright, [], 'test aus @playwright/test importiert, stattdessen: import { test } from \'../utils/test\'')
    assert.match(source, /import\s*\{\s*test\s*\}\s*from\s*'\.\.\/utils\/test'/)
  })
}
