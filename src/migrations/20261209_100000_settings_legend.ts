import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Legende der Störungsstufen (Issue #349): Platz und Seiten. Vorgabe: Karte unter dem Banner auf Startseite, Störung und
// Verlauf. Die Vorgabe wirkt auch auf bestehende Zeilen, damit die Legende ohne Entscheidung des Betreibers erscheint.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_settings_legend_placement" AS ENUM('card', 'compact', 'side');
  ALTER TABLE "settings" ADD COLUMN "legend_placement" "enum_settings_legend_placement" DEFAULT 'card';
  ALTER TABLE "settings" ADD COLUMN "legend_on_home" boolean DEFAULT true;
  ALTER TABLE "settings" ADD COLUMN "legend_on_incident" boolean DEFAULT true;
  ALTER TABLE "settings" ADD COLUMN "legend_on_history" boolean DEFAULT true;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "settings" DROP COLUMN "legend_placement";
  ALTER TABLE "settings" DROP COLUMN "legend_on_home";
  ALTER TABLE "settings" DROP COLUMN "legend_on_incident";
  ALTER TABLE "settings" DROP COLUMN "legend_on_history";
  DROP TYPE "public"."enum_settings_legend_placement";`)
}
