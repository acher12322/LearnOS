import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type LocalDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;
export type LocalConnection = { db: LocalDatabase; close: () => Promise<void> };

export async function connectLocalPglite(): Promise<LocalConnection> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = process.env.PGLITE_DATA_DIR?.trim() || ".data/pglite";
  if (dir !== "memory://") await mkdir(dir, { recursive: true });
  const client = await PGlite.create(dir);
  try {
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    return { db, close: () => client.close() };
  } catch (error) {
    await client.close();
    throw error;
  }
}
