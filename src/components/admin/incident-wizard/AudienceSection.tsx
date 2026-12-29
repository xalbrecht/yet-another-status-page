import React, { useState } from 'react'
import { useAdminText, type AdminText } from '@/lib/i18n/admin-client'
import { applyTemplateAudience, audienceIsEmpty, resolveAudience, type Audience, type AudienceInput } from '@/lib/audience'

/**
 * Schritt „Benachrichtigen“ der geführten Seiten (#443): alle Abonnenten oder Gruppen und Einzelne. Zustand und Daten
 * kommen von den Assistenten.
 */
export type AudienceGroup = { id: number; name: string; members?: number }
export type AudiencePerson = { id: number; label: string }
export type AudienceTemplate = { id: number; audience?: Audience; hasIndividuals?: boolean }

/**
 * `templateId`: Vorlage, aus der die Wahl stammt. `hidden`: Sie bringt Einzelne mit, die der Benutzer nicht sehen darf.
 * `touched`: Der Benutzer hat die Wahl selbst geändert. Eine nur vorbelegte Wahl verfällt mit ihrer Vorlage.
 */
export type AudienceChoice = { value: Audience; templateId: number | null; hidden: boolean; touched: boolean }
export const NO_CHOICE: AudienceChoice = { value: { audience: 'all', audienceGroups: [], audienceSubscribers: [] }, templateId: null, hidden: false, touched: false }

/** Ohne eigene Änderung zurück auf „alle“ (andere Vorlage ohne Auswahl, andere Dienstgruppe). */
export const dropPreset = (current: AudienceChoice): AudienceChoice => (current.touched ? current : NO_CHOICE)

export function applyChoice(current: AudienceChoice, template: AudienceTemplate | null, canPickSubscribers: boolean): AudienceChoice {
  if (template?.audience?.audience !== 'selected') return dropPreset(current)
  return {
    value: applyTemplateAudience(current.value, template.audience),
    templateId: template.id,
    hidden: !canPickSubscribers && Boolean(template.hasIndividuals),
    touched: false,
  }
}

export const audienceMissing = (choice: AudienceChoice): boolean => !choice.hidden && audienceIsEmpty(choice.value)

/** Felder für den Anfragekörper der Routen `from-template`. */
export function choiceBody(choice: AudienceChoice, canPickSubscribers: boolean): AudienceInput {
  const { audience, audienceGroups, audienceSubscribers } = resolveAudience(choice.value)
  if (audience !== 'selected') return {}
  return {
    audience,
    audienceGroups,
    ...(canPickSubscribers ? { audienceSubscribers } : {}),
    ...(choice.templateId === null ? {} : { templateId: choice.templateId }),
  }
}

/** Wer benachrichtigt wird, in Worten (Kopf des Schritts und Vorschau). */
export function audienceSummary(choice: AudienceChoice, groups: AudienceGroup[], ta: AdminText): string {
  const { audience, audienceGroups, audienceSubscribers } = resolveAudience(choice.value)
  if (audience !== 'selected') return ta('All subscribers')
  const parts: string[] = []
  const names = groups.filter((group) => audienceGroups.includes(group.id)).map((group) => group.name)
  if (names.length) parts.push(names.join(', '))
  if (audienceSubscribers.length) parts.push(ta('{count} chosen individually').replace('{count}', String(audienceSubscribers.length)))
  if (choice.hidden) parts.push(ta('Individual subscribers are also selected'))
  return parts.join(' + ') || ta('Nobody chosen yet')
}

const toggle = (ids: number[], id: number, on: boolean) => (on ? [...ids, id] : ids.filter((candidate) => candidate !== id))

export function AudienceSection({
  value,
  onChange,
  hasHiddenIndividuals,
  canPickSubscribers,
  groups,
  subscribers,
}: {
  value: Audience
  onChange: (next: Audience) => void
  hasHiddenIndividuals: boolean
  canPickSubscribers: boolean
  groups: AudienceGroup[]
  subscribers: AudiencePerson[]
}) {
  const ta = useAdminText()
  const [filter, setFilter] = useState('')
  const audience = value.audience === 'selected' ? 'selected' : 'all'
  const chosen = resolveAudience(value)
  const groupIds = (value.audienceGroups ?? []) as number[]
  const personIds = (value.audienceSubscribers ?? []) as number[]
  const shown = subscribers.filter((person) => person.label.toLowerCase().includes(filter.trim().toLowerCase()))
  const empty = !hasHiddenIndividuals && audienceIsEmpty(value)
  return (
    <>
      <div className="iw-seg" role="radiogroup" aria-label={ta('Notify')}>
        {(
          [
            ['all', ta('All subscribers')],
            ['selected', ta('Selected groups and subscribers')],
          ] as const
        ).map(([option, label]) => (
          <label key={option} className={audience === option ? 'iw-sel' : ''}>
            <input type="radio" name="iw-audience" data-testid={`audience-${option}`} checked={audience === option} onChange={() => onChange({ ...value, audience: option })} />
            {label}
          </label>
        ))}
      </div>
      {audience === 'all' && <p className="iw-hint">{ta('Those who subscribe to individual service groups only get messages about them.')}</p>}
      {audience === 'selected' && (
        <div className="iw-cols">
          <div data-testid="audience-groups">
            <span className="iw-label">{ta('Subscriber groups')}</span>
            {groups.map((group) => (
              <label className="iw-svc" key={group.id}>
                <input type="checkbox" checked={chosen.audienceGroups.includes(group.id)} onChange={(event) => onChange({ ...value, audienceGroups: toggle(groupIds, group.id, event.target.checked) })} />
                <span className="iw-name">{group.name}</span>
                {group.members !== undefined && <span className="iw-hint">{ta('{count} members').replace('{count}', String(group.members))}</span>}
              </label>
            ))}
            <p className="iw-hint">{groups.length ? ta('Every subscriber in these groups who may receive notifications') : ta('There are no subscriber groups yet.')}</p>
          </div>
          {canPickSubscribers && (
            <div data-testid="audience-people">
              <span className="iw-label">{ta('Individual subscribers')}</span>
              {subscribers.length > 10 && <input type="text" value={filter} placeholder={ta('Search subscribers')} aria-label={ta('Search subscribers')} onChange={(event) => setFilter(event.target.value)} />}
              <div className="iw-people">
                {shown.map((person) => (
                  <label className="iw-svc" key={person.id}>
                    <input type="checkbox" checked={chosen.audienceSubscribers.includes(person.id)} onChange={(event) => onChange({ ...value, audienceSubscribers: toggle(personIds, person.id, event.target.checked) })} />
                    <span className="iw-name">{person.label}</span>
                  </label>
                ))}
              </div>
              <p className="iw-hint">{ta('In addition to the groups. A subscriber chosen twice gets one message')}</p>
            </div>
          )}
        </div>
      )}
      {audience === 'selected' && hasHiddenIndividuals && <p className="iw-warn" data-testid="audience-hidden">{ta('Individual subscribers are also selected')}</p>}
      {empty && <p className="iw-warn" data-testid="audience-empty">{ta('Choose at least one group or subscriber, or notify all subscribers.')}</p>}
    </>
  )
}
