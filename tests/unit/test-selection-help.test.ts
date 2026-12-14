import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decideSelection, lookup, type ListedTest, type SelectionTable } from '../../scripts/test-selection'

/** Issue #392: Änderungen an der Hilfe wählen nur die Hilfe-Tests, nicht die großen Töpfe @statusseite und @system. */
const table = JSON.parse(readFileSync('tests/test-selection.json', 'utf8')) as SelectionTable

const HELP_SPECS = ['help-public.spec.ts', 'help-admin.spec.ts', 'help-contacts.spec.ts', 'help-legend.spec.ts']
const tests: ListedTest[] = [
  ...HELP_SPECS.map((file) => ({ file, title: 'Hilfe', tags: [file === 'help-admin.spec.ts' ? '@admin' : '@public', '@hilfe'] })),
  { file: 'status-page.spec.ts', title: 'Seite', tags: ['@public', '@statusseite'] },
  { file: 'roles.spec.ts', title: 'Rollen', tags: ['@admin', '@system'] },
]
const decide = (changed: string[]) => decideSelection({ event: 'pull_request', labels: [], changed, tests, table })

test('die Pfade der Hilfe zeigen nur auf @hilfe', () => {
  for (const file of [
    'src/lib/help/store.ts',
    'src/components/help/HelpLayout.tsx',
    'src/components/admin/help/index.tsx',
    'src/app/(frontend)/help/[[...id]]/page.tsx',
    'src/app/api/help/search-index/route.ts',
    'help/de/lesen.md',
    'help/en/read.md',
  ]) {
    assert.deepEqual(lookup(file, table.pfade)?.tags, ['@hilfe'], file)
  }
})

test('@hilfe ist ein bekannter Bereich, die Standardhilfe wird geprüft', () => {
  assert.ok(table.tags.bereich.includes('@hilfe'))
  assert.ok(table.geprueftePfade.includes('help/**'))
})

test('eine Änderung an der Hilfe wählt genau die Hilfe-Specs', () => {
  for (const changed of [['src/lib/help/store.ts'], ['help/de/lesen.md'], ['src/components/help/HelpLegend.tsx', 'src/lib/help/legend.ts']]) {
    const selection = decide(changed)
    assert.equal(selection.mode, 'some', changed.join(', '))
    if (selection.mode === 'some') assert.deepEqual(selection.files, HELP_SPECS.map((file) => `tests/e2e/${file}`).sort())
  }
})

test('die vier Hilfe-Specs tragen den Tag @hilfe', () => {
  for (const file of HELP_SPECS) assert.match(readFileSync(`tests/e2e/${file}`, 'utf8'), /tag: \[[^\]]*'@hilfe'/, file)
})

test('der Workflow startet bei einer Auswahl beide Shards und trennt mit --shard', () => {
  const workflow = readFileSync('.github/workflows/e2e-tests.yml', 'utf8')
  assert.ok(!/\[ "\$SHARD" = "1" \]; \}/.test(workflow), 'die Auswahl läuft nicht mehr nur im Shard 1')
  assert.match(workflow, /E2E_MODE" = "some" \].*--shard|--shard=\$SHARD\/\$SHARD_TOTAL/s)
  assert.match(workflow, /--pass-with-no-tests/)
})
