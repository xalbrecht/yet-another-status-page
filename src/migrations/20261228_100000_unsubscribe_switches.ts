import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Abmeldelink je Abonnent und global abschaltbar (Issue #435). Vorgabe an: Vorhandene Daten verhalten sich wie bisher.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "subscribers" ADD COLUMN "allow_unsubscribe" boolean DEFAULT true;
   ALTER TABLE "email_settings" ADD COLUMN "unsubscribe_links" boolean DEFAULT true;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "subscribers" DROP COLUMN "allow_unsubscribe";
   ALTER TABLE "email_settings" DROP COLUMN "unsubscribe_links";`)
}
