import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Namen der Grundrollen auf Deutsch (Issue #337), nur auf Servern mit deutscher Oberfläche (DEFAULT_LANGUAGE de, auch de-DE).
// Die Migration setzt den Namen nur, wenn er noch dem alten Standardnamen entspricht: Ein vom Admin geänderter Name bleibt.
// Die Kennungen (`servicedesk`, `produktmanager`) bleiben unverändert. Neue Installationen bekommen den Namen schon aus
// `ensureBuiltInRoles` (src/lib/rights-store.ts).
const isGerman = () => /^de(\b|[-_])/i.test(process.env.DEFAULT_LANGUAGE ?? '')

export async function up({ db }: MigrateUpArgs): Promise<void> {
  if (!isGerman()) return
  await db.execute(sql`
   UPDATE "roles" SET "name" = 'ServiceDesk' WHERE "id" = 'servicedesk' AND "name" = 'Service desk';
  UPDATE "roles" SET "name" = 'Produktmanager' WHERE "id" = 'produktmanager' AND "name" = 'Product manager';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   UPDATE "roles" SET "name" = 'Service desk' WHERE "id" = 'servicedesk' AND "name" = 'ServiceDesk';
  UPDATE "roles" SET "name" = 'Product manager' WHERE "id" = 'produktmanager' AND "name" = 'Produktmanager';`)
}
