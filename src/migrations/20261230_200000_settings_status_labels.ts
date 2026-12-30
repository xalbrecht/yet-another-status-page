import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Eigene Statusnamen (Issue #458): Spalten mit denselben Namen und Typen wie im Original v1.0.0, aber ohne Vorgabe.
// Leere Spalten zeigen den Text der Sprachdatei, vorhandene Installationen sehen deshalb gleich aus.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "settings" ADD COLUMN "status_labels_service_operational" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_service_degraded" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_service_partial" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_service_major" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_service_maintenance" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_incident_investigating" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_incident_identified" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_incident_monitoring" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_incident_resolved" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_incident_ongoing" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_maintenance_upcoming" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_maintenance_in_progress" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_maintenance_completed" varchar;
   ALTER TABLE "settings" ADD COLUMN "status_labels_maintenance_cancelled" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "settings" DROP COLUMN "status_labels_service_operational";
   ALTER TABLE "settings" DROP COLUMN "status_labels_service_degraded";
   ALTER TABLE "settings" DROP COLUMN "status_labels_service_partial";
   ALTER TABLE "settings" DROP COLUMN "status_labels_service_major";
   ALTER TABLE "settings" DROP COLUMN "status_labels_service_maintenance";
   ALTER TABLE "settings" DROP COLUMN "status_labels_incident_investigating";
   ALTER TABLE "settings" DROP COLUMN "status_labels_incident_identified";
   ALTER TABLE "settings" DROP COLUMN "status_labels_incident_monitoring";
   ALTER TABLE "settings" DROP COLUMN "status_labels_incident_resolved";
   ALTER TABLE "settings" DROP COLUMN "status_labels_incident_ongoing";
   ALTER TABLE "settings" DROP COLUMN "status_labels_maintenance_upcoming";
   ALTER TABLE "settings" DROP COLUMN "status_labels_maintenance_in_progress";
   ALTER TABLE "settings" DROP COLUMN "status_labels_maintenance_completed";
   ALTER TABLE "settings" DROP COLUMN "status_labels_maintenance_cancelled";`)
}
