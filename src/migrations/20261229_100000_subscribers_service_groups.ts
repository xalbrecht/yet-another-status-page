import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Die Dienstgruppenwahl der Abonnenten heißt jetzt `serviceGroups` (Issue #439): `groups` bezeichnet wie im Original die
// Abonnentengruppen. Es ändert sich nur der Name des Felds in den Verknüpfungszeilen, die Wahl bleibt erhalten.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   UPDATE "subscribers_rels" SET "path" = 'serviceGroups' WHERE "path" = 'groups';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   UPDATE "subscribers_rels" SET "path" = 'groups' WHERE "path" = 'serviceGroups';`)
}
