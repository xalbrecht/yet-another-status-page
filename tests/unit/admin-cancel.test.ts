import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { CollectionConfig, GlobalConfig } from 'payload'
import { CANCEL_BUTTON, withCancelButton, withCancelButtonGlobal } from '@/lib/admin-cancel'

test('eine Sammlung bekommt den Knopf „Abbrechen“ vor die Dokumentsteuerung, vorhandene Einträge bleiben', () => {
  const plain = withCancelButton({ slug: 'a', fields: [] } as CollectionConfig)
  assert.deepEqual(plain.admin?.components?.edit?.beforeDocumentControls, [CANCEL_BUTTON])

  const other = withCancelButton({
    slug: 'b',
    fields: [],
    admin: { group: 'X', components: { Description: 'd', edit: { beforeDocumentControls: ['vorhanden'] } } },
  } as unknown as CollectionConfig)
  assert.deepEqual(other.admin?.components?.edit?.beforeDocumentControls, [CANCEL_BUTTON, 'vorhanden'])
  assert.equal(other.admin?.group, 'X')
  assert.equal(other.admin?.components?.Description, 'd')
})

test('ein Global bekommt den Knopf unter components.elements', () => {
  const plain = withCancelButtonGlobal({ slug: 'g', fields: [] } as GlobalConfig)
  assert.deepEqual(plain.admin?.components?.elements?.beforeDocumentControls, [CANCEL_BUTTON])
})

test('die Konfiguration hängt den Knopf an alle Sammlungen und alle Globals', () => {
  const config = readFileSync('payload.config.ts', 'utf8')
  assert.match(config, /\]\.map\(withCancelButton\),/)
  assert.match(config, /\]\.map\(withCancelButtonGlobal\),/)
})
