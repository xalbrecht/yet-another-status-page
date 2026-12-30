import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const flatten = (value: unknown, prefix = ''): [string, string][] =>
  Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) =>
    typeof entry === 'string' ? [[key, entry] as [string, string]] : flatten(entry, `${prefix}${key}.`),
  )
const de = new Map(flatten(JSON.parse(readFileSync('locales/de.json', 'utf8'))))

test('Die Box über den Servicegruppen heißt „Statusübersicht“, der Filterknopf „Alle“', () => {
  assert.equal(de.get('lagebild.allGroups'), 'Statusübersicht')
  assert.equal(de.get('lagebild.filterAll'), 'Alle')
  assert.equal(de.get('lagebild.groupsHeading'), 'Servicegruppen')
})

test('Öffentliche Texte sagen „Servicegruppen“, nicht „Dienstgruppen“', () => {
  const rest = [...de].filter(([key, text]) => /^(sub|subpref|api|mail|lagebild)\./.test(key) && text.includes('Dienstgrupp'))
  assert.deepEqual(rest, [])
})
