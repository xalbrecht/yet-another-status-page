import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { up, down } from '@/migrations/20261209_400000_drop_old_settings_fields'
import { dropTestDatabase } from './drop-test-database'

/**
 * Die Migration gegen eine echte PostgreSQL (Issue #318). Läuft nur mit gesetztem `TEST_DATABASE_URL`, sonst übersprungen.
 * Die Migration nennt das Schema `public` ausdrücklich, deshalb legt der Test eine eigene Datenbank an und entfernt sie am Ende.
 * Ausgangslage ist der Stand nach #311 und #312: die Globals `status_message` und `availability_settings` tragen die Werte,
 * die alten Spalten und die alte Regeltabelle in `settings` stehen daneben (mit älteren, abweichenden Werten).
 */
const url = process.env.TEST_DATABASE_URL

const SETUP = `
  create type enum_settings_report_heat_ended_style as enum ('label', 'hatch');
  create type enum_settings_report_sheet_active_style as enum ('marks', 'hints');
  create type enum_settings_classification_rules_field as enum ('title', 'updates');
  create type enum_settings_classification_rules_match as enum ('contains', 'starts');
  create type enum_settings_classification_rules_classification as enum ('maintenance', 'none', 'degraded', 'partial', 'major');
  create type enum_availability_settings_classification_rules_field as enum ('title', 'updates');
  create type enum_availability_settings_classification_rules_match as enum ('contains', 'starts');
  create type enum_availability_settings_classification_rules_classification as enum ('maintenance', 'none', 'degraded', 'partial', 'major');
  create type enum_availability_settings_report_heat_ended_style as enum ('label', 'hatch');
  create type enum_availability_settings_report_sheet_active_style as enum ('marks', 'hints');
  create table settings (
    id serial primary key, title varchar,
    maintenance_mode_enabled boolean default false, custom_status_message varchar, availability_target numeric default 99,
    report_heat_ended_style enum_settings_report_heat_ended_style default 'label',
    report_sheet_active_style enum_settings_report_sheet_active_style default 'marks');
  create table settings_classification_rules (
    _order integer not null, _parent_id integer not null, id varchar primary key,
    field enum_settings_classification_rules_field default 'title' not null,
    match enum_settings_classification_rules_match default 'contains' not null,
    classification enum_settings_classification_rules_classification default 'partial' not null, words varchar not null);
  create table status_message (id serial primary key, maintenance_mode_enabled boolean default false, custom_status_message varchar);
  create table availability_settings (
    id serial primary key, availability_target numeric default 99,
    report_heat_ended_style enum_availability_settings_report_heat_ended_style default 'label',
    report_sheet_active_style enum_availability_settings_report_sheet_active_style default 'marks');
  create table availability_settings_classification_rules (
    _order integer not null, _parent_id integer not null, id varchar primary key,
    field enum_availability_settings_classification_rules_field default 'title' not null,
    match enum_availability_settings_classification_rules_match default 'contains' not null,
    classification enum_availability_settings_classification_rules_classification default 'partial' not null, words varchar not null);
  insert into settings (title, maintenance_mode_enabled, custom_status_message, availability_target, report_heat_ended_style, report_sheet_active_style)
    values ('Status', false, 'alt', 99, 'label', 'marks');
  insert into settings_classification_rules (_order, _parent_id, id, field, match, classification, words) values (1, 1, 'alt1', 'title', 'contains', 'partial', 'alt');
  insert into status_message (maintenance_mode_enabled, custom_status_message) values (true, 'Wartung bis 18 Uhr');
  insert into availability_settings (availability_target, report_heat_ended_style, report_sheet_active_style) values (99.5, 'hatch', 'hints');
  insert into availability_settings_classification_rules (_order, _parent_id, id, field, match, classification, words) values
    (1, 1, 'r1', 'updates', 'starts', 'major', 'Ausfall'), (2, 1, 'r2', 'title', 'contains', 'maintenance', 'Wartung');`

test('Migration: up entfernt die alten Felder in settings, down stellt sie mit den Werten der Globals wieder her', { skip: !url, timeout: 60_000 }, async () => {
  const admin = new pg.Client({ connectionString: url })
  await admin.connect()
  const name = `drop_old_settings_${Date.now()}`
  await admin.query(`create database ${name}`)
  const target = new URL(url!)
  target.pathname = `/${name}`
  const pool = new pg.Pool({ connectionString: target.toString(), max: 1 })
  const migrate = (fn: typeof up) => fn({ db: drizzle(pool) } as unknown as Parameters<typeof up>[0])
  const rows = async (sql: string) => (await pool.query(sql)).rows
  try {
    await pool.query(SETUP)

    await migrate(up)
    const columns = (await rows(`select table_name || '.' || column_name as c from information_schema.columns where table_schema = 'public'`)).map((r) => r.c)
    for (const gone of ['settings.maintenance_mode_enabled', 'settings.custom_status_message', 'settings.availability_target', 'settings.report_heat_ended_style', 'settings.report_sheet_active_style']) {
      assert.ok(!columns.includes(gone), `${gone} bleibt stehen`)
    }
    assert.ok(columns.includes('settings.title'), 'übrige Spalten bleiben')
    assert.deepEqual(await rows(`select 1 from information_schema.tables where table_schema = 'public' and table_name = 'settings_classification_rules'`), [])
    assert.deepEqual((await rows(`select typname from pg_type where typname like 'enum_settings_%' order by 1`)), [])
    // Die Globals bleiben unberührt
    assert.equal((await rows(`select custom_status_message as m from status_message`))[0].m, 'Wartung bis 18 Uhr')
    assert.equal((await rows(`select count(*)::int as n from availability_settings_classification_rules`))[0].n, 2)

    await migrate(down)
    assert.deepEqual(await rows(`select maintenance_mode_enabled as m, custom_status_message as t, availability_target::float as a, report_heat_ended_style::text as h, report_sheet_active_style::text as s from settings`), [
      { m: true, t: 'Wartung bis 18 Uhr', a: 99.5, h: 'hatch', s: 'hints' },
    ])
    assert.deepEqual(await rows(`select _order, _parent_id, id, field::text as field, match::text as match, classification::text as classification, words from settings_classification_rules order by _order`), [
      { _order: 1, _parent_id: 1, id: 'r1', field: 'updates', match: 'starts', classification: 'major', words: 'Ausfall' },
      { _order: 2, _parent_id: 1, id: 'r2', field: 'title', match: 'contains', classification: 'maintenance', words: 'Wartung' },
    ])
    assert.equal((await rows(`select count(*)::int as n from pg_constraint where conname = 'settings_classification_rules_parent_id_fk'`))[0].n, 1)

    // Nach dem Rückweg lässt sich die Migration wieder ausführen
    await migrate(up)
    assert.deepEqual(await rows(`select 1 from pg_type where typname = 'enum_settings_report_heat_ended_style'`), [])
  } finally {
    await pool.end()
    await dropTestDatabase(admin, name)
    await admin.end()
  }
})
