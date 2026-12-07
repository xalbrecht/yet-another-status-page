import type { CollectionConfig, PayloadRequest } from 'payload'
import { isLocalLoginDisabled } from '@/lib/oidc'
import { isDemoMode, getDemoUserEmail } from '@/lib/demo'
import { getServerUrl } from '@/lib/utils'
import { ta } from '@/lib/i18n/admin'
import { adminOnlyField, rightOnly, rightOnlyField, rightOrSelf } from '@/lib/access'
import { refusal } from '@/lib/api-refusal'
import { checkAssignmentChange, type AssignmentRefusal } from '@/lib/assignment-guard'
import { ROLE_ADMIN, hasRole, rolesOf, type RoleUser } from '@/lib/roles'
import { mayChangeAccount, rightsOfRole, scopeOf } from '@/lib/rights'
import { getMatrix } from '@/lib/rights-store'
import { getAreaMap } from '@/lib/areas-store'

const isProduction = process.env.NODE_ENV === 'production'

// Check if password login should be disabled (SSO-only mode)
const disablePasswordLogin = isLocalLoginDisabled()

// Extract cookie domain from SERVER_URL
const getCookieDomain = (): string | undefined => {
  const serverUrl = getServerUrl()
  try {
    const url = new URL(serverUrl)
    // For localhost, return undefined (no domain restriction)
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      return undefined
    }
    // Return the hostname for cookie domain
    return url.hostname
  } catch {
    return undefined
  }
}

/**
 * Ändern und Löschen fremder Konten: nur mit Rechten, die das Konto nicht übersteigen (siehe `mayChangeAccount`). Interne Aufrufe
 * ohne Benutzer sind frei.
 */
const mayTouchAccount = async (req: PayloadRequest, target: RoleUser & { id?: number | string }): Promise<boolean> =>
  !req.user || mayChangeAccount(req.user as RoleUser & { id?: number | string }, target, await getMatrix(req.payload), await getAreaMap(req.payload))

/** Meldungen zu den Gründen von `checkAssignmentChange` (Issue #335). */
const ASSIGNMENT_REFUSALS: Record<AssignmentRefusal, string> = {
  'no-right': ta('You may not assign service groups.'),
  'own-account': ta('You cannot change your own service group assignments.'),
  'role-not-held': ta('Assignments only for roles the account already has. An admin sets the roles.'),
  'unknown-area': ta('The area does not exist.'),
  'area-outside-scope': ta('You can only assign or remove areas inside your own scope.'),
  'account-protected': ta('You cannot change an account with more rights than your own.'),
}

/** Zählt die Admins außer dem Benutzer mit der Kennung `exceptId`. */
const otherAdmins = async (req: PayloadRequest, exceptId: number | string): Promise<number> =>
  (
    await req.payload.count({
      collection: 'users',
      overrideAccess: true,
      where: { and: [{ roles: { equals: 'admin' } }, { id: { not_equals: exceptId } }] },
      req,
    })
  ).totalDocs

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: ta('User'), plural: ta('Users') },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['name', 'email', 'roles', 'isTest', 'createdAt'],
    group: ta('Admin'),
  },
  auth: {
    useAPIKey: true,
    // Disable database sessions - use stateless JWT
    // Sessions cause issues behind reverse proxy
    useSessions: false,
    cookies: {
      domain: getCookieDomain(),
      secure: isProduction,
      sameSite: 'Lax',
    },
    // Disable password login when OIDC_DISABLE_LOCAL_LOGIN=true
    // Keep email field for user identification
    ...(disablePasswordLogin && {
      disableLocalStrategy: {
        enableFields: true,
      },
    }),
  },
  access: {
    // Zugang zum Admin-Bereich nur mit mindestens einer Rolle
    admin: ({ req: { user } }) => rolesOf(user as RoleUser).length > 0,
    // Wer `users.manage` trägt (Vorgabe: Admin), verwaltet alle Benutzer, alle anderen sehen und ändern nur den eigenen Datensatz (ohne Rollenfelder)
    read: rightOrSelf('users.manage'),
    create: rightOnly('users.manage'),
    update: rightOrSelf('users.manage'),
    delete: rightOnly('users.manage'),
  },
  hooks: {
    // Der erste Benutzer einer leeren Installation wird Admin, sonst sperrt sich die Erstinstallation aus
    beforeValidate: [
      async ({ data, operation, req }) => {
        if (operation !== 'create' || !data) return data
        const { totalDocs } = await req.payload.count({ collection: 'users', overrideAccess: true, req })
        return totalDocs === 0 ? { ...data, roles: ['admin'] } : data
      },
    ],
    // Der letzte Admin behält die Rolle und bleibt bestehen. Ein Konto mit Admin-Rolle löscht nur ein Admin oder das Konto selbst.
    beforeDelete: [
      async ({ id, req }) => {
        const doc = (await req.payload.findByID({ collection: 'users', id, depth: 0, overrideAccess: true, req })) as RoleUser & { id?: number | string }
        if (!(await mayTouchAccount(req, { ...doc, id }))) throw new Error(ta('You cannot change an account with more rights than your own.'))
        if (hasRole(doc, ROLE_ADMIN) && (await otherAdmins(req, id)) === 0) throw new Error(ta('The last admin cannot be deleted.'))
      },
    ],
    beforeChange: [
      async ({ data, originalDoc, operation, req }) => {
        // Payload lässt Verweise einer entfernten Zuweisungszeile in `users_rels` stehen und löscht sie nur für Felder, die im
        // Schreibvorgang vorkommen. Eine neue Zeile ohne `areas` erbte sonst die Bereiche (auch „Gesamt“) der früheren Zeile mit
        // derselben Nummer. Jede Zuweisung bekommt deshalb ausdrücklich eine Liste, notfalls eine leere.
        if (Array.isArray(data?.assignments)) {
          data.assignments = data.assignments.map((assignment: Record<string, unknown>) => ({ ...assignment, areas: assignment.areas ?? [] }))
        }
        if (operation === 'update') {
          // Wer `users.manage` trägt, übernimmt sonst über E-Mail, Passwort oder Schlüssel ein Konto mit mehr Rechten
          if (!(await mayTouchAccount(req, originalDoc))) throw new Error(ta('You cannot change an account with more rights than your own.'))
        }
        // Zuweisungen ändern Admin und Träger von `groups.assign`, dieser nur im eigenen Bereich (Issue #335). Interne Aufrufe sind frei.
        if (req.user && data && 'assignments' in data) {
          const refused = checkAssignmentChange({
            actor: req.user as RoleUser & { id?: number | string },
            target: operation === 'create' ? { roles: [], assignments: [] } : (originalDoc as RoleUser & { id?: number | string }),
            next: data.assignments ?? [],
            matrix: await getMatrix(req.payload),
            areas: await getAreaMap(req.payload),
          })
          if (refused) throw refusal(ASSIGNMENT_REFUSALS[refused])
        }
        if (operation === 'update' && hasRole(originalDoc as RoleUser, ROLE_ADMIN)) {
          // Auch `roles: null` oder eine leere Liste nimmt die Rolle weg
          if (data?.roles !== undefined && !rolesOf({ roles: data.roles ?? [] }).includes(ROLE_ADMIN) && (await otherAdmins(req, originalDoc.id)) === 0) {
            throw new Error(ta('The last admin cannot lose the admin role.'))
          }
        }
        return data
      },
      ({ data, originalDoc, operation, req }) => {
        // In demo mode, block password changes for the demo user when the
        // request comes from a logged-in admin UI session. Internal calls
        // (seed/reset) run without `req.user`, so they remain allowed.
        if (isDemoMode() && operation === 'update' && req.user) {
          const email = data?.email || originalDoc?.email
          if (email === getDemoUserEmail() && data?.password) {
            throw new Error(ta('Password changes are disabled in demo mode.'))
          }
        }
        return data
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: ta('Full Name'),
    },
    {
      name: 'roles',
      type: 'relationship',
      relationTo: 'roles',
      hasMany: true,
      label: ta('Roles'),
      access: { create: adminOnlyField, update: adminOnlyField },
      admin: {
        description: ta('User roles for access control. Without a role the user cannot enter the admin area. The rights of several roles add up'),
      },
    },
    {
      name: 'assignments',
      type: 'array',
      label: ta('Service group assignments'),
      access: { create: rightOnlyField('groups.assign'), update: rightOnlyField('groups.assign') },
      admin: {
        description: ta('Per role: the areas that apply in it. Without an assignment and without an area the role has no access'),
      },
      fields: [
        { name: 'role', type: 'relationship', relationTo: 'roles', required: true, label: ta('Role') },
        {
          name: 'areas',
          type: 'relationship',
          relationTo: 'areas',
          hasMany: true,
          label: ta('Areas'),
          // Nur zur Bedienung: Wer nicht Admin ist, sieht nur Bereiche seines eigenen Bereichs. Entscheiden tut der Hook oben.
          filterOptions: async ({ req }) => {
            const user = req.user as RoleUser
            if (!user || hasRole(user, ROLE_ADMIN)) return true
            const [matrix, areas] = await Promise.all([getMatrix(req.payload), getAreaMap(req.payload)])
            const own = scopeOf(user, 'groups.assign', matrix, areas)
            if (own === 'all') return true
            return { id: { in: Object.keys(areas).filter((id) => areas[id].every((group) => own.includes(Number(group)))) } }
          },
          admin: { description: ta('The areas that apply in this role. “Gesamt” covers all service groups') },
        },
      ],
    },
    {
      // Nur für die Oberfläche: Rechte der eigenen Rollen, damit Client-Komponenten Knöpfe und Kacheln zeigen. Nie gespeichert,
      // nur im eigenen Datensatz gefüllt, die Zugriffsprüfung des Servers liest sie nicht.
      name: 'matrix',
      type: 'json',
      virtual: true,
      access: { create: () => false, update: () => false },
      admin: { hidden: true, disableListColumn: true, disableListFilter: true, disableBulkEdit: true },
      hooks: {
        afterRead: [
          async ({ siblingData, req }) => {
            const own = req.user && String((siblingData as { id?: unknown }).id) === String(req.user.id)
            if (!own) return undefined
            const matrix = await getMatrix(req.payload)
            return Object.fromEntries(rolesOf(siblingData as RoleUser).map((role) => [role, rightsOfRole(matrix, role)]))
          },
        ],
      },
    },
    {
      name: 'isTest',
      type: 'checkbox',
      defaultValue: false,
      label: ta('Test record'),
      admin: {
        position: 'sidebar',
        description: ta('Only a marker for takeover and evaluation. Changes no behavior: test subscribers still receive notifications, test users can still sign in'),
      },
    },
  ],
}
