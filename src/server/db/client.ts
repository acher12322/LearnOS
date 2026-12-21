import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { connectLocalPglite } from "./pglite-loader";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
type Connection = { db: Database; close: () => Promise<void> };

interface CloudflareHyperdriveBinding {
  connectionString?: string;
}

function getCloudflareHyperdriveUrl(): string | null {
  try {
    const cfCtx = (
      globalThis as unknown as Record<
        symbol,
        { env?: { HYPERDRIVE?: CloudflareHyperdriveBinding } } | undefined
      >
    )[Symbol.for("__cloudflare-context__")];
    const conn = cfCtx?.env?.HYPERDRIVE?.connectionString?.trim();
    return conn || null;
  } catch {
    return null;
  }
}

function isCloudflareWorkerRuntime(): boolean {
  if (process.env.CLOUDFLARE_RUNTIME === "1") return true;
  if (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") {
    return true;
  }
  return false;
}

async function connectPostgres(url: string, cloudflare: boolean): Promise<Connection> {
  const { default: postgres } = await import("postgres");
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const sql = postgres(
    url,
    cloudflare
      ? {
          prepare: false,
          max: 5,
          idle_timeout: 5,
          connect_timeout: 15,
          fetch_types: false,
        }
      : { prepare: false }
  );
  return { db: drizzle(sql, { schema }), close: () => sql.end() };
}

async function connect(): Promise<Connection> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    return connectPostgres(url, false);
  }
  return connectLocalPglite();
}

// Share in-flight initialization across concurrent requests on Node.js / local PGlite.
// On Cloudflare Workers (workerd), TCP sockets cannot be shared across isolated requests,
// so each Worker request uses Cloudflare Hyperdrive (edge pooled TLS connection) or a fresh client.
const state = globalThis as typeof globalThis & { learnosConnection?: Promise<Connection> };

export async function getDb(): Promise<Database> {
  if (isCloudflareWorkerRuntime()) {
    const hyperdriveUrl = getCloudflareHyperdriveUrl();
    const targetUrl = hyperdriveUrl || process.env.DATABASE_URL?.trim();
    if (!targetUrl) {
      throw new Error("Missing Hyperdrive / DATABASE_URL binding in Cloudflare runtime");
    }
    const conn = await connectPostgres(targetUrl, true);
    return conn.db;
  }

  state.learnosConnection ??= connect().catch((error) => {
    delete state.learnosConnection;
    throw error;
  });
  return (await state.learnosConnection).db;
}

export async function closeDb(): Promise<void> {
  const connection = await state.learnosConnection;
  if (connection) {
    await connection.close();
    delete state.learnosConnection;
  }
}
