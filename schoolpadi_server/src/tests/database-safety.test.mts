import assert from "node:assert/strict";
import test from "node:test";
import {
  assertDatabaseTargetAllowed,
  isDatabaseTargetAllowed,
  isSupabaseHost,
} from "../config/database-safety.js";

const supabaseHost = "db.abcdefghijklmnopqrst.supabase.co";

test("schoolpadi-prefixed database names remain allowed", () => {
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "schoolpadi_server_dev",
      host: "127.0.0.1",
      allowSupabasePostgres: false,
    }),
    true,
  );
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "schoolpadi_server_prod",
      host: "db.example.invalid",
      allowSupabasePostgres: false,
    }),
    true,
  );
});

test("Supabase postgres is allowed only with explicit opt-in and a valid Supabase host", () => {
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "postgres",
      host: supabaseHost,
      allowSupabasePostgres: true,
    }),
    true,
  );
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "postgres",
      host: "aws-0-eu-west-1.pooler.supabase.com",
      allowSupabasePostgres: true,
    }),
    true,
  );
  assert.equal(isSupabaseHost("DB.ABCDEFGHIJKLMNOPQRST.SUPABASE.CO."), true);
});

test("postgres without opt-in is rejected", () => {
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "postgres",
      host: supabaseHost,
      allowSupabasePostgres: false,
    }),
    false,
  );
});

test("opt-in cannot allow postgres on arbitrary PostgreSQL hosts", () => {
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "postgres",
      host: "db.example.com",
      allowSupabasePostgres: true,
    }),
    false,
  );
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "postgres",
      host: "aws-0-region.pooler.supabase.com.attacker.test",
      allowSupabasePostgres: true,
    }),
    false,
  );
});

test("invalid database names are rejected and the assertion explains the guard", () => {
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "schoolpadi",
      host: supabaseHost,
      allowSupabasePostgres: true,
    }),
    false,
  );
  assert.equal(
    isDatabaseTargetAllowed({
      databaseName: "postgresql",
      host: supabaseHost,
      allowSupabasePostgres: true,
    }),
    false,
  );
  assert.throws(
    () =>
      assertDatabaseTargetAllowed({
        databaseName: "postgres",
        host: "localhost",
        allowSupabasePostgres: false,
      }),
    /schoolpadi_server_.*explicitly enable Supabase postgres access/,
  );
});
