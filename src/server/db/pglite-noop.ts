import type { LocalConnection } from "./pglite-loader";

export async function connectLocalPglite(): Promise<LocalConnection> {
  throw new Error("DATABASE_URL is required in Cloudflare cloud runtime");
}
