'use client'

import React, { useState } from 'react'
import { useAdminText } from '@/lib/i18n/admin-client'
import { diffRoles, validateNewRole } from '@/lib/rights-dialog'
import type { Right } from '@/lib/rights'
import { parseJsonBody } from '@/lib/response-body'
import { RolesMatrixView, type RightRow, type RoleColumn } from './RolesMatrixView'

/** Meldung aus der Antwort von Payload (`errors[0].message`), sonst der HTTP-Status. */
function apiMessage(status: number, body: unknown, withStatus: (status: number) => string): string {
  const errors = typeof body === 'object' && body !== null ? (body as { errors?: unknown }).errors : undefined
  const first = Array.isArray(errors) ? (errors[0] as { message?: unknown } | undefined) : undefined
  return typeof first?.message === 'string' && first.message !== '' ? first.message : withStatus(status)
}

/** Zustand und Aufrufe des Dialogs „Rollen und Rechte“. Rechte und Namen gelten nach „Speichern“, Anlegen und Löschen sofort. */
export const RolesEditor: React.FC<{ rights: readonly RightRow[]; roles: readonly RoleColumn[] }> = ({ rights, roles: initial }) => {
  const ta = useAdminText()
  const [base, setBase] = useState<RoleColumn[]>([...initial])
  const [draft, setDraft] = useState<RoleColumn[]>([...initial])
  const [newName, setNewName] = useState('')
  const [newError, setNewError] = useState('')
  const [askDelete, setAskDelete] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  const { changes, rightCount } = diffRoles(base, draft)
  const dirty = changes.length > 0

  async function call(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<boolean> {
    const response = await fetch(path, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (response.ok) return true
    const parsed = parseJsonBody(await response.text())
    setError(apiMessage(response.status, parsed, (code) => ta('The server answered with an error (HTTP {status}).').replace('{status}', String(code))))
    return false
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : ta('Unknown error'))
    } finally {
      setBusy(false)
    }
  }

  const toggle = (roleId: string, right: Right) =>
    setDraft((rows) => rows.map((role) => (role.id !== roleId ? role : { ...role, rights: role.rights.includes(right) ? role.rights.filter((r) => r !== right) : [...role.rights, right] })))
  const rename = (roleId: string, name: string) => setDraft((rows) => rows.map((role) => (role.id === roleId ? { ...role, name } : role)))

  const save = () =>
    run(async () => {
      const saved = new Set<string>()
      for (const change of changes) {
        if (!change.name.trim()) {
          setError(ta('The name of a role must not be empty.'))
          break
        }
        if (!(await call(`/api/roles/${encodeURIComponent(change.id)}`, 'PATCH', { name: change.name.trim(), rights: change.rights }))) break
        saved.add(change.id)
      }
      // Gespeicherte Rollen gelten als neuer Ausgangsstand (Name gekürzt, wie gesendet), der Rest bleibt im Entwurf
      const trimmed = (role: RoleColumn): RoleColumn => ({ ...role, name: role.name.trim() })
      setBase((rows) => rows.map((role) => (saved.has(role.id) ? trimmed(draft.find((d) => d.id === role.id) as RoleColumn) : role)))
      setDraft((rows) => rows.map((role) => (saved.has(role.id) ? trimmed(role) : role)))
      if (saved.size === changes.length) setStatus(ta('Saved. The changes apply immediately.'))
    })

  const discard = () => {
    setDraft(base.map((role) => ({ ...role })))
    setError('')
    setStatus('')
  }

  const add = () =>
    run(async () => {
      const check = validateNewRole(newName, draft.map((role) => role.id))
      if (!check.ok) {
        setNewError(check.error === 'empty' ? ta('Please enter a name.') : ta('The identifier "{id}" already exists.').replace('{id}', check.id))
        return
      }
      setNewError('')
      const name = newName.trim()
      if (!(await call('/api/roles', 'POST', { id: check.id, name, rights: [] }))) return
      const role: RoleColumn = { id: check.id, name, rights: [], users: 0, fixed: false, builtIn: false }
      setBase((rows) => [...rows, role])
      setDraft((rows) => [...rows, role])
      setNewName('')
      setStatus(ta('Role created.'))
    })

  const remove = (roleId: string) =>
    run(async () => {
      if (!(await call(`/api/roles/${encodeURIComponent(roleId)}`, 'DELETE'))) return
      setBase((rows) => rows.filter((role) => role.id !== roleId))
      setDraft((rows) => rows.filter((role) => role.id !== roleId))
      setAskDelete(null)
      setStatus(ta('Role deleted.'))
    })

  return (
    <div className="roles-dialog">
      <h1>{ta('Roles and rights')}</h1>
      <p className="roles-dialog__lead">
        {ta(
          'Each role is a set of rights. A user with several roles has the rights of all their roles. The scope of service groups stays with the user.',
        )}
      </p>

      <div className="roles-dialog__bar" role="status" data-testid="roles-status">
        <span className="roles-dialog__bar-text">
          {dirty ? (
            <>
              <strong>{ta('Unsaved changes')}</strong> · {ta('{count} rights changed').replace('{count}', String(rightCount))}
            </>
          ) : (
            status || ta('No changes')
          )}
        </span>
        <button type="button" className="btn btn--style-secondary btn--size-medium" disabled={!dirty || busy} onClick={discard} data-testid="roles-discard">
          {ta('Discard')}
        </button>
        <button type="button" className="btn btn--style-primary btn--size-medium" disabled={!dirty || busy} onClick={save} data-testid="roles-save">
          {ta('Save')}
        </button>
      </div>
      {error && <p className="roles-dialog__error" role="alert" data-testid="roles-error">{error}</p>}

      <div className="roles-dialog__new">
        <label htmlFor="new-role-name">{ta('New role')}</label>
        <input id="new-role-name" type="text" value={newName} placeholder={ta('e.g. Observer')} data-testid="new-role-name" onChange={(event) => { setNewName(event.target.value); setNewError('') }} />
        <button type="button" className="btn btn--style-primary btn--size-medium" disabled={busy} onClick={add} data-testid="new-role-add">
          {ta('Create role')}
        </button>
        {newError && <span className="roles-dialog__error" role="alert" data-testid="new-role-error">{newError}</span>}
        <span className="roles-dialog__hint">{ta('The identifier is derived from the name and cannot be changed later. A new role has no rights at first.')}</span>
      </div>

      <RolesMatrixView rights={rights} roles={draft} askDelete={askDelete} busy={busy} onToggle={toggle} onRename={rename} onAskDelete={setAskDelete} onDelete={remove} />

      <div className="roles-dialog__notes">
        <p>{ta('The admin role always has all rights, also future ones. Its column cannot be changed.')}</p>
        <p>{ta('"Assign roles" and "Define roles" are not rights that can be given. They stay with the admin role, because both would lead to the admin role.')}</p>
        <p>{ta('A role can only be deleted if no user carries it and it is not a built-in role.')}</p>
      </div>
    </div>
  )
}
