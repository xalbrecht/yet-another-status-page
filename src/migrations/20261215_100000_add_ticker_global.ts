import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Laufband und Kennzeichnung der Umgebung als eigenes Global (Issue #398). Vorgabe: Laufband aus, keine Kennzeichnung.
// Die Seitenhäkchen und „schließbar“ stehen auf „an“, damit ein später eingeschaltetes Laufband überall erscheint.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_ticker_style" AS ENUM('info', 'hint', 'warn', 'ok', 'neutral');
   CREATE TYPE "public"."enum_ticker_speed" AS ENUM('slow', 'normal', 'fast');
   CREATE TYPE "public"."enum_ticker_environment" AS ENUM('none', 'test', 'dev');
   CREATE TABLE "ticker" (
   	"id" serial PRIMARY KEY NOT NULL,
   	"enabled" boolean DEFAULT false,
   	"text" varchar,
   	"style" "enum_ticker_style" DEFAULT 'info',
   	"speed" "enum_ticker_speed" DEFAULT 'normal',
   	"show_on_home" boolean DEFAULT true,
   	"show_on_incident" boolean DEFAULT true,
   	"show_on_history" boolean DEFAULT true,
   	"show_on_admin" boolean DEFAULT true,
   	"dismissible" boolean DEFAULT true,
   	"show_from" timestamp(3) with time zone,
   	"show_until" timestamp(3) with time zone,
   	"link" varchar,
   	"environment" "enum_ticker_environment" DEFAULT 'none',
   	"updated_at" timestamp(3) with time zone,
   	"created_at" timestamp(3) with time zone
   );`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "ticker" CASCADE;
   DROP TYPE "public"."enum_ticker_style";
   DROP TYPE "public"."enum_ticker_speed";
   DROP TYPE "public"."enum_ticker_environment";`)
}
