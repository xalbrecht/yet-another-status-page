import React from 'react'
import { useAdminText } from '@/lib/i18n/admin-client'
import { RIGHT_GROUPS } from '@/lib/rights-dialog'
import type { Right } from '@/lib/rights'

/** Eine Zeile der Matrix. Die Texte kommen aufgelöst vom Server (`rights-text.ts` ist Server-Code). */
export type RightRow = { id: Right; label: string; description: string; scoped: boolean }

export type RoleColumn = {
  id: string
  name: string
  rights: readonly string[]
  users: number
  /** Die Rolle Admin: alle Rechte, nicht änderbar, nicht löschbar. */
  fixed: boolean
  /** Grundrollen lassen sich nicht löschen. */
  builtIn: boolean
}

type Props = {
  rights: readonly RightRow[]
  roles: readonly RoleColumn[]
  askDelete: string | null
  busy: boolean
  onToggle: (roleId: string, right: Right) => void
  onRename: (roleId: string, name: string) => void
  onAskDelete: (roleId: string | null) => void
  onDelete: (roleId: string) => void
}

/** Matrix aus Rechten (Zeilen) und Rollen (Spalten). Reine Darstellung, der Zustand liegt in `RolesEditor`. */
export const RolesMatrixView: React.FC<Props> = ({ rights, roles, askDelete, busy, onToggle, onRename, onAskDelete, onDelete }) => {
  const ta = useAdminText()
  const byId = new Map(rights.map((row) => [row.id, row]))
  const groupTitle = {
    incidents: ta('Incidents and maintenances'),
    reports: ta('Reports and log'),
    services: ta('Services and subscribers'),
    system: ta('Administration and system'),
  } as const
  const warnings: Partial<Record<Right, string>> = {
    'users.manage': ta('Changes neither roles nor accounts with the admin role, but email and password of other accounts.'),
    'settings.manage': ta('Gives access to stored credentials (SMTP, SMS).'),
    'groups.assign': ta('Needs the right “Users”, which is set with it.'),
  }
  const columns = `minmax(18rem, 1.6fr) repeat(${roles.length}, minmax(9.5rem, 1fr))`
  const total = rights.length
  const whyNotDeletable = (role: RoleColumn) =>
    role.fixed ? ta('fixed, cannot be deleted') : role.builtIn ? ta('built-in role, cannot be deleted') : ta('carried by {count} users').replace('{count}', String(role.users))

  return (
    <div className="roles-matrix" data-testid="roles-matrix">
      <div className="roles-matrix__scroll">
        <div className="roles-matrix__grid" style={{ gridTemplateColumns: columns, minWidth: `${18 + roles.length * 9.5}rem` }} role="table" aria-label={ta('Roles and rights')}>
          <div className="roles-matrix__row roles-matrix__row--head" role="row">
            <div className="roles-matrix__cell roles-matrix__cell--label" role="columnheader">{ta('Right')}</div>
            {roles.map((role) => {
              const count = role.fixed ? total : role.rights.filter((right) => byId.has(right as Right)).length
              const deletable = !role.fixed && !role.builtIn && role.users === 0
              return (
                <div className="roles-matrix__cell roles-matrix__cell--role" role="columnheader" key={role.id} data-testid={`role-head-${role.id}`}>
                  {role.fixed ? (
                    <strong className="roles-matrix__name">{role.name}</strong>
                  ) : (
                    <input
                      type="text"
                      className="roles-matrix__name-input"
                      value={role.name}
                      disabled={busy}
                      aria-label={ta('Name of the role {id}').replace('{id}', role.id)}
                      data-testid={`role-name-${role.id}`}
                      onChange={(event) => onRename(role.id, event.target.value)}
                    />
                  )}
                  <code className="roles-matrix__id">{role.id}</code>
                  <span className="roles-matrix__meta">
                    {role.users === 1 ? ta('1 user') : ta('{count} users').replace('{count}', String(role.users))} ·{' '}
                    {ta('{count} of {total} rights').replace('{count}', String(count)).replace('{total}', String(total))}
                  </span>
                  {deletable && askDelete !== role.id && (
                    <button type="button" className="roles-matrix__small" data-testid={`role-delete-${role.id}`} disabled={busy} onClick={() => onAskDelete(role.id)}>
                      {ta('Delete')}
                    </button>
                  )}
                  {deletable && askDelete === role.id && (
                    <span className="roles-matrix__confirm">
                      <button type="button" className="roles-matrix__small roles-matrix__small--danger" data-testid={`role-delete-confirm-${role.id}`} disabled={busy} onClick={() => onDelete(role.id)}>
                        {ta('Yes, delete')}
                      </button>
                      <button type="button" className="roles-matrix__small" disabled={busy} onClick={() => onAskDelete(null)}>{ta('No')}</button>
                    </span>
                  )}
                  {!deletable && <span className="roles-matrix__meta" data-testid={`role-undeletable-${role.id}`}>{whyNotDeletable(role)}</span>}
                </div>
              )
            })}
          </div>

          <div className="roles-matrix__group" role="row">{ta('Admin only (cannot be assigned)')}</div>
          {([
            { key: 'assign', label: ta('Assign roles'), description: ta('Give users roles or take them away') },
            { key: 'define', label: ta('Define roles'), description: ta('Create and rename roles and change their rights (this page)') },
          ] as const).map((row) => (
            <div className="roles-matrix__row" role="row" key={row.key} data-testid={`locked-row-${row.key}`}>
              <div className="roles-matrix__cell roles-matrix__cell--label" role="rowheader">
                <span><strong>{row.label}</strong> <span className="roles-matrix__badge">{ta('locked · admin only')}</span></span>
                <span className="roles-matrix__meta">{row.description}</span>
              </div>
              {roles.map((role) => (
                <div className="roles-matrix__cell roles-matrix__cell--check" role="cell" key={role.id}>
                  <input type="checkbox" checked={role.fixed} disabled aria-label={`${row.label}: ${role.name}`} />
                </div>
              ))}
            </div>
          ))}

          {RIGHT_GROUPS.map((group) => (
            <React.Fragment key={group.key}>
              <div className="roles-matrix__group" role="row">{groupTitle[group.key]}</div>
              {group.rights.map((id) => {
                const row = byId.get(id)
                if (!row) return null
                return (
                  <div className="roles-matrix__row" role="row" key={id} data-testid={`right-row-${id}`}>
                    <div className="roles-matrix__cell roles-matrix__cell--label" role="rowheader">
                      <span>
                        <strong>{row.label}</strong>
                        {row.scoped && <span className="roles-matrix__badge roles-matrix__badge--scope">{ta('with group scope')}</span>}
                      </span>
                      <span className="roles-matrix__meta">{row.description}</span>
                      {warnings[id] && <span className="roles-matrix__warn">{warnings[id]}</span>}
                    </div>
                    {roles.map((role) => (
                      <div className="roles-matrix__cell roles-matrix__cell--check" role="cell" key={role.id}>
                        <input
                          type="checkbox"
                          checked={role.fixed || role.rights.includes(id)}
                          disabled={role.fixed || busy}
                          aria-label={`${row.label}: ${role.name}`}
                          data-testid={`right-${id}-${role.id}`}
                          onChange={() => onToggle(role.id, id)}
                        />
                      </div>
                    ))}
                  </div>
                )
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  )
}
