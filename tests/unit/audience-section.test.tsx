import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ReactElement } from 'react'
import { renderToStaticMarkup as renderPlain } from 'react-dom/server'
import { withAdminText } from './i18n-helpers'
import {
  applyChoice,
  AudienceSection,
  audienceMissing,
  choiceBody,
  dropPreset,
  NO_CHOICE,
  type AudienceChoice,
} from '@/components/admin/incident-wizard/AudienceSection'

const render = (node: ReactElement) => renderPlain(withAdminText(node))
const noop = () => {}
const groups = [{ id: 1, name: 'Finanzverfahren', members: 17 }]
const subscribers = [{ id: 5, label: 'anna.beispiel@example.org' }]
const selected = (ids: number[] = [], people: number[] = []) => ({ audience: 'selected' as const, audienceGroups: ids, audienceSubscribers: people })

test('bei „alle“ gibt es keine Listen', () => {
  const markup = render(<AudienceSection value={{ audience: 'all' }} onChange={noop} hasHiddenIndividuals={false} canPickSubscribers groups={groups} subscribers={subscribers} />)
  assert.ok(!markup.includes('Finanzverfahren'))
  assert.ok(!markup.includes('anna.beispiel'))
})

test('Auswahl mit Recht: Gruppen mit Mitgliederzahl und Einzelne', () => {
  const markup = render(<AudienceSection value={selected([1])} onChange={noop} hasHiddenIndividuals={false} canPickSubscribers groups={groups} subscribers={subscribers} />)
  assert.ok(markup.includes('Finanzverfahren'))
  assert.ok(markup.includes('17'))
  assert.ok(markup.includes('anna.beispiel@example.org'))
})

test('ohne Recht: keine Einzelauswahl, bei verborgenen Einzelnen der Hinweis', () => {
  const markup = render(<AudienceSection value={selected()} onChange={noop} hasHiddenIndividuals canPickSubscribers={false} groups={groups} subscribers={subscribers} />)
  assert.ok(!markup.includes('anna.beispiel'))
  assert.ok(markup.includes('data-testid="audience-hidden"'))
  assert.ok(!markup.includes('data-testid="audience-empty"'))
})

test('leere Auswahl fehlt, mit verborgenen Einzelnen nicht', () => {
  const choice: AudienceChoice = { value: selected(), templateId: null, hidden: false, touched: false }
  assert.equal(audienceMissing(choice), true)
  assert.equal(audienceMissing({ ...choice, hidden: true }), false)
  assert.equal(audienceMissing(NO_CHOICE), false)
})

test('Vorlage mit Auswahl ersetzt die Wahl, mit Recht ist nichts verborgen', () => {
  const first = applyChoice(NO_CHOICE, { id: 3, audience: selected(), hasIndividuals: true }, false)
  assert.deepEqual([first.templateId, first.hidden, first.touched], [3, true, false])
  assert.equal(applyChoice(NO_CHOICE, { id: 3, audience: selected([], [5]), hasIndividuals: true }, true).hidden, false)
})

test('nur vorbelegt: Vorlage mit „alle“, ohne Vorlage und Gruppenwechsel fallen auf „alle“ zurück', () => {
  const preset = applyChoice(NO_CHOICE, { id: 3, audience: selected([1]), hasIndividuals: true }, false)
  assert.deepEqual(applyChoice(preset, { id: 4, audience: { audience: 'all' } }, false), NO_CHOICE)
  assert.deepEqual(applyChoice(preset, null, false), NO_CHOICE)
  assert.deepEqual(dropPreset(preset), NO_CHOICE)
})

test('selbst geändert: Die Wahl bleibt samt Herkunft', () => {
  const own: AudienceChoice = { value: selected([1]), templateId: 3, hidden: true, touched: true }
  assert.deepEqual(applyChoice(own, { id: 4, audience: { audience: 'all' } }, false), own)
  assert.deepEqual(applyChoice(own, null, false), own)
  assert.deepEqual(dropPreset(own), own)
})

test('Anfragekörper: „alle“ schickt nichts, die Auswahl nennt ihre Vorlage', () => {
  assert.deepEqual(choiceBody(NO_CHOICE, true), {})
  assert.deepEqual(choiceBody({ value: selected([1], [5]), templateId: 3, hidden: false, touched: false }, true), { audience: 'selected', audienceGroups: [1], audienceSubscribers: [5], templateId: 3 })
  assert.deepEqual(choiceBody({ value: selected([1]), templateId: null, hidden: false, touched: false }, false), { audience: 'selected', audienceGroups: [1] })
})
