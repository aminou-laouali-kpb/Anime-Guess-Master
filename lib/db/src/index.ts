import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Without a timeout, an unreachable database would hang requests until the
  // OS gives up on the TCP connection (minutes).
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000,
  // Same for a connection that goes silent while a query is running. Not
  // statement_timeout: it is sent as a startup parameter, which connection
  // poolers may refuse.
  query_timeout: 8_000,
  keepAlive: true,
  max: 10,
});

// An idle client can error (database restart, network drop). Without a
// listener Node treats it as an uncaught exception.
pool.on("error", (err) => {
  console.error("Postgres pool error:", err.message);
});

const pooled = drizzle(pool, { schema });
type Transaction = typeof pooled.transaction;

// Drizzle runs "begin" before the block that gives the connection back to the
// pool: each "begin" that fails would lose one of the 10 connections until the
// restart. So take and release the connection here, and close it after any error.
const transaction: Transaction = async (run, config) => {
  const client = await pool.connect();
  const onError = (err: Error) => console.error("Postgres connection error:", err.message);
  client.on("error", onError); // without a listener: an uncaught exception
  try {
    const result = await drizzle(client, { schema }).transaction(run, config);
    client.off("error", onError);
    client.release();
    return result;
  } catch (err) {
    client.release(true);
    throw err;
  }
};

export const db = Object.assign(pooled, { transaction });

export * from "./schema";
export { ensureSchema } from "./ensure-schema";
