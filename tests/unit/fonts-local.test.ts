import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Die Schrift kommt aus dem Repository (Issue #354). Ein Abruf bei Google brächte den Entwicklungsserver, den Docker-Test
 * und den Bau von der Erreichbarkeit der Google-Server ab.
 */
const SRC = join(process.cwd(), 'src')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return /\.(ts|tsx|css|scss|mjs|js)$/.test(name) ? [path] : []
  })
}

test('im Quelltext steht kein next/font/google und kein Verweis auf Google Fonts', () => {
  const hits = files(SRC).filter((file) => /next\/font\/google|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(readFileSync(file, 'utf8')))
  assert.deepEqual(hits, [])
})

test('die Schriftdatei und der Lizenztext liegen im Repository', () => {
  const dir = join(SRC, 'assets', 'fonts')
  assert.ok(existsSync(join(dir, 'inter-latin-variable.woff2')), 'Schriftdatei fehlt')
  assert.match(readFileSync(join(dir, 'Inter-OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/)
  // woff2 beginnt mit der Kennung „wOF2“
  assert.equal(readFileSync(join(dir, 'inter-latin-variable.woff2')).subarray(0, 4).toString('latin1'), 'wOF2')
})

test('fonts.ts bindet die Datei über next/font/local mit der Variable --font-inter ein', () => {
  const source = readFileSync(join(SRC, 'lib', 'fonts.ts'), 'utf8')
  assert.match(source, /from 'next\/font\/local'/)
  assert.match(source, /inter-latin-variable\.woff2/)
  assert.match(source, /variable: '--font-inter'/)
})
