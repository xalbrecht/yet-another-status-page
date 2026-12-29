import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Empfängerwahl an Störungen und Wartungen (Issue #442). Bestehende Einträge gehen weiter an „alle“.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_incidents_audience" AS ENUM('all', 'selected');
   CREATE TYPE "public"."enum_maintenances_audience" AS ENUM('all', 'selected');
   ALTER TABLE "incidents" ADD COLUMN "audience" "enum_incidents_audience" DEFAULT 'all';
   ALTER TABLE "maintenances" ADD COLUMN "audience" "enum_maintenances_audience" DEFAULT 'all';
   UPDATE "incidents" SET "audience" = 'all' WHERE "audience" IS NULL;
   UPDATE "maintenances" SET "audience" = 'all' WHERE "audience" IS NULL;

   ALTER TABLE "incidents_rels" ADD COLUMN "subscriber_groups_id" integer;
   ALTER TABLE "incidents_rels" ADD COLUMN "subscribers_id" integer;
   ALTER TABLE "incidents_rels" ADD CONSTRAINT "incidents_rels_subscriber_groups_fk" FOREIGN KEY ("subscriber_groups_id") REFERENCES "public"."subscriber_groups"("id") ON DELETE cascade ON UPDATE no action;
   ALTER TABLE "incidents_rels" ADD CONSTRAINT "incidents_rels_subscribers_fk" FOREIGN KEY ("subscribers_id") REFERENCES "public"."subscribers"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "incidents_rels_subscriber_groups_id_idx" ON "incidents_rels" USING btree ("subscriber_groups_id");
   CREATE INDEX "incidents_rels_subscribers_id_idx" ON "incidents_rels" USING btree ("subscribers_id");

   ALTER TABLE "maintenances_rels" ADD COLUMN "subscriber_groups_id" integer;
   ALTER TABLE "maintenances_rels" ADD COLUMN "subscribers_id" integer;
   ALTER TABLE "maintenances_rels" ADD CONSTRAINT "maintenances_rels_subscriber_groups_fk" FOREIGN KEY ("subscriber_groups_id") REFERENCES "public"."subscriber_groups"("id") ON DELETE cascade ON UPDATE no action;
   ALTER TABLE "maintenances_rels" ADD CONSTRAINT "maintenances_rels_subscribers_fk" FOREIGN KEY ("subscribers_id") REFERENCES "public"."subscribers"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "maintenances_rels_subscriber_groups_id_idx" ON "maintenances_rels" USING btree ("subscriber_groups_id");
   CREATE INDEX "maintenances_rels_subscribers_id_idx" ON "maintenances_rels" USING btree ("subscribers_id");`)
}

// Die Empfängerwahl an Störungen und Wartungen geht verloren.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "incidents_rels" WHERE "path" IN ('audienceGroups', 'audienceSubscribers');
   DELETE FROM "maintenances_rels" WHERE "path" IN ('audienceGroups', 'audienceSubscribers');
   ALTER TABLE "incidents_rels" DROP COLUMN "subscriber_groups_id";
   ALTER TABLE "incidents_rels" DROP COLUMN "subscribers_id";
   ALTER TABLE "maintenances_rels" DROP COLUMN "subscriber_groups_id";
   ALTER TABLE "maintenances_rels" DROP COLUMN "subscribers_id";
   ALTER TABLE "incidents" DROP COLUMN "audience";
   ALTER TABLE "maintenances" DROP COLUMN "audience";
   DROP TYPE "public"."enum_incidents_audience";
   DROP TYPE "public"."enum_maintenances_audience";`)
}
