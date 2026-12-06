import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const connectionString = process.env.DATABASE_ROLE_URL || process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL не настроена.");

const database = new URL(connectionString);
const local = ["localhost", "127.0.0.1", "[::1]"].includes(database.hostname);
// Connection-string SSL options override pg's ssl option. Set the intended mode here.
if (!local) database.searchParams.set("sslmode", "verify-full");

export const pool = new pg.Pool({
  connectionString: database.toString(),
  max: 5,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 30_000,
});
pool.on("error", err => console.error("Сбой фонового подключения PostgreSQL", err.code || "database_error"));

export const q = (text, params) => pool.query(text, params);

export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function migrate() {
  const dir = new URL("./migrations/", import.meta.url);
  const migrations = (await readdir(dir)).filter(name => /^\d{3}-[a-z-]+\.sql$/.test(name)).sort();
  await transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(981036240)");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map(row => row.name));
    for (const name of migrations) {
      if (applied.has(name)) continue;
      await client.query(await readFile(new URL(name, dir), "utf8"));
      await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [name]);
    }
  });
}
