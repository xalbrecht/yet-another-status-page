import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MessageTemplates } from '@/collections/MessageTemplates'
import { SMS_TEXT_MAX_LENGTH } from '@/lib/template-text'
import de from '../../locales/de.json' with { type: 'json' }

type FieldLike = { name?: string; maxLength?: number; validate?: (value: string, options: { siblingData: Record<string, unknown> }) => true | string; admin?: { description?: string } }
const smsBody = (): FieldLike => {
  const found = (MessageTemplates.fields as FieldLike[]).find((f) => f.name === 'smsBody')
  assert.ok(found, 'Feld smsBody fehlt')
  return found
}

test('ein SMS-Text über der Grenze wird abgelehnt, nicht gekürzt', () => {
  const field = smsBody()
  assert.equal(field.maxLength, SMS_TEXT_MAX_LENGTH)
  const result = field.validate?.('x'.repeat(SMS_TEXT_MAX_LENGTH + 1), { siblingData: { kind: 'incident' } })
  assert.notEqual(result, true, 'ein zu langer SMS-Text muss die Prüfung nicht bestehen')
})

test('der Hinweis am SMS-Text sagt, dass längere Texte abgelehnt werden (deutsch und englisch)', () => {
  // Die Unit-Tests laufen mit DEFAULT_LANGUAGE=de: `ta()` liefert die deutsche Übersetzung.
  const german = smsBody().admin?.description ?? ''
  assert.match(german, /abgelehnt/)
  assert.doesNotMatch(german, /gekürzt/)
  const keys = Object.keys(de.admin).filter((key) => key.includes('A short text for SMS'))
  assert.equal(keys.length, 1, 'genau ein Hinweistext zum SMS-Text im Wörterbuch')
  assert.match(keys[0], /rejected/)
  assert.doesNotMatch(keys[0], /\bcut\b/)
  assert.equal((de.admin as Record<string, string>)[keys[0]], german)
})
