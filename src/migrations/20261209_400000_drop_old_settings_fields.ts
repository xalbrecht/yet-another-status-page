import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Alte Felder aus `settings` entfernen (Issue #318, Folge von #311 und #312). Die Werte liegen seit den Migrationen
// `20261203_100000_add_status_message_global` und `20261203_200000_add_availability_settings_global` in den Globals
// `status_message` und `availability_settings`. Entfällt:
//   - die Spalten `maintenance_mode_enabled` und `custom_status_message` (Statusmeldung),
//   - die Spalten `availability_target`, `report_heat_ended_style` und `report_sheet_active_style` (Verfügbarkeitsbericht),
//   - die Tabelle `settings_classification_rules` mit ihren drei Enum-Typen und die zwei Enum-Typen der Spalten.
// Voraussetzung: Das Image mit #311 und #312 läuft überall, ein Zurückrollen auf ein älteres Image ist nicht mehr vorgesehen.
// `down` legt die Strukturen an und kopiert die Werte und Regeln aus den Globals zurück (wie die `down` von #311 und #312).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "settings_classification_rules" CASCADE;
   DROP TYPE "public"."enum_settings_classification_rules_classification";
   DROP TYPE "public"."enum_settings_classification_rules_match";
   DROP TYPE "public"."enum_settings_classification_rules_field";
   ALTER TABLE "settings" DROP COLUMN "maintenance_mode_enabled";
   ALTER TABLE "settings" DROP COLUMN "custom_status_message";
   ALTER TABLE "settings" DROP COLUMN "availability_target";
   ALTER TABLE "settings" DROP COLUMN "report_heat_ended_style";
   ALTER TABLE "settings" DROP COLUMN "report_sheet_active_style";
   DROP TYPE "public"."enum_settings_report_heat_ended_style";
   DROP TYPE "public"."enum_settings_report_sheet_active_style";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_settings_report_heat_ended_style" AS ENUM('label', 'hatch');
   CREATE TYPE "public"."enum_settings_report_sheet_active_style" AS ENUM('marks', 'hints');
   CREATE TYPE "public"."enum_settings_classification_rules_field" AS ENUM('title', 'updates');
   CREATE TYPE "public"."enum_settings_classification_rules_match" AS ENUM('contains', 'starts');
   CREATE TYPE "public"."enum_settings_classification_rules_classification" AS ENUM('maintenance', 'none', 'degraded', 'partial', 'major');
   ALTER TABLE "settings" ADD COLUMN "maintenance_mode_enabled" boolean DEFAULT false;
   ALTER TABLE "settings" ADD COLUMN "custom_status_message" varchar;
   ALTER TABLE "settings" ADD COLUMN "availability_target" numeric DEFAULT 99;
   ALTER TABLE "settings" ADD COLUMN "report_heat_ended_style" "enum_settings_report_heat_ended_style" DEFAULT 'label';
   ALTER TABLE "settings" ADD COLUMN "report_sheet_active_style" "enum_settings_report_sheet_active_style" DEFAULT 'marks';
   CREATE TABLE "settings_classification_rules" (
   	"_order" integer NOT NULL,
   	"_parent_id" integer NOT NULL,
   	"id" varchar PRIMARY KEY NOT NULL,
   	"field" "enum_settings_classification_rules_field" DEFAULT 'title' NOT NULL,
   	"match" "enum_settings_classification_rules_match" DEFAULT 'contains' NOT NULL,
   	"classification" "enum_settings_classification_rules_classification" DEFAULT 'partial' NOT NULL,
   	"words" varchar NOT NULL
   );
   ALTER TABLE "settings_classification_rules" ADD CONSTRAINT "settings_classification_rules_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."settings"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "settings_classification_rules_order_idx" ON "settings_classification_rules" USING btree ("_order");
   CREATE INDEX "settings_classification_rules_parent_id_idx" ON "settings_classification_rules" USING btree ("_parent_id");

   UPDATE "settings" SET
     "maintenance_mode_enabled" = (SELECT COALESCE("maintenance_mode_enabled", false) FROM "status_message" ORDER BY "id" LIMIT 1),
     "custom_status_message" = (SELECT "custom_status_message" FROM "status_message" ORDER BY "id" LIMIT 1)
   WHERE EXISTS (SELECT 1 FROM "status_message");
   UPDATE "settings" SET
     "availability_target" = (SELECT "availability_target" FROM "availability_settings" ORDER BY "id" LIMIT 1),
     "report_heat_ended_style" = (SELECT ("report_heat_ended_style"::text)::"enum_settings_report_heat_ended_style" FROM "availability_settings" ORDER BY "id" LIMIT 1),
     "report_sheet_active_style" = (SELECT ("report_sheet_active_style"::text)::"enum_settings_report_sheet_active_style" FROM "availability_settings" ORDER BY "id" LIMIT 1)
   WHERE EXISTS (SELECT 1 FROM "availability_settings");
   INSERT INTO "settings_classification_rules" ("_order", "_parent_id", "id", "field", "match", "classification", "words")
   SELECT r."_order", (SELECT "id" FROM "settings" ORDER BY "id" LIMIT 1), r."id",
     (r."field"::text)::"enum_settings_classification_rules_field",
     (r."match"::text)::"enum_settings_classification_rules_match",
     (r."classification"::text)::"enum_settings_classification_rules_classification",
     r."words"
   FROM "availability_settings_classification_rules" r
   WHERE EXISTS (SELECT 1 FROM "settings");`)
}
