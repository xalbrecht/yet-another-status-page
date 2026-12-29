/**
 * Namen und Beschreibungen der Rechte (Issue #314), getrennt von `rights.ts`: Diese Datei zieht die Übersetzung des Admins
 * nach (Server), `rights.ts` bleibt rein und darf in Client-Komponenten.
 */
import { ta } from '@/lib/i18n/admin'
import type { Right } from '@/lib/rights'

/** Namen und Beschreibungen der Rechte. Englisch ist der Schlüssel im Wörterbuch (`locales/de.json`, Block `admin`). */
export const RIGHT_INFO: Record<Right, { label: string; description: string }> = {
  'incidents.read': { label: 'Incidents: read', description: 'Read incidents (within the own service groups)' },
  'incidents.write': { label: 'Incidents: create, change, delete', description: 'Create, change and delete incidents (within the own service groups)' },
  'maintenances.read': { label: 'Maintenances: read', description: 'Read maintenances (within the own service groups)' },
  'maintenances.write': { label: 'Maintenances: create, change, delete', description: 'Create, change and delete maintenances (within the own service groups)' },
  'templates.manage': { label: 'Message templates', description: 'Read, create, change and delete message templates' },
  'notifications.manage': { label: 'Notifications: drafts and sending', description: 'Edit notification drafts and send notifications (within the own service groups)' },
  'report.view': { label: 'Availability report: view and export', description: 'View and export the availability report (within the own service groups)' },
  'report.send': { label: 'Availability report: send by email', description: 'Send the availability report by email (within the own service groups)' },
  'statuslog.read': { label: 'Status log: read', description: 'Read the status log (within the own service groups)' },
  'services.read': { label: 'Services and service groups: read', description: 'Read services and service groups' },
  'services.write': { label: 'Services and service groups: change', description: 'Create, change and delete services and service groups' },
  'services.shortcode.write': { label: 'Short code of services', description: 'Set and change the short code of services (within the own service groups)' },
  'subscribers.manage': { label: 'Subscribers', description: 'Read, create, change and delete subscribers' },
  'subscriber-groups.manage': { label: 'Subscriber groups', description: 'Create, change and delete subscriber groups' },
  'users.manage': { label: 'Users', description: 'Read, create, change and delete user accounts, including email and password' },
  'media.manage': { label: 'Media', description: 'Upload, change and delete media files' },
  'settings.manage': { label: 'Settings, email settings, SMS settings', description: 'Change the website settings, the email settings and the SMS settings, including the credentials stored there' },
  'report-settings.manage': { label: 'Availability report settings and status message', description: 'Change the availability report settings and the status message' },
  'ticker.manage': { label: 'Ticker and environment label', description: 'Change the ticker with the daily message and the environment label (test system, development system)' },
  'system.info': { label: 'System information', description: 'View the system information' },
  'statuslog.rebuild': { label: 'Status log: rebuild', description: 'Rebuild the status log and convert past incidents into maintenances' },
  'groups.assign': { label: 'Assign service groups to users', description: 'Assign service groups to users (only groups of the own scope)' },
}

export const rightLabel = (right: Right): string => ta(RIGHT_INFO[right].label)
export const rightDescription = (right: Right): string => ta(RIGHT_INFO[right].description)
