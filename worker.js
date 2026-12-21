// OpenNext handles HTTP. A scheduled invocation has no HTTP request context,
// so open and close its own Hyperdrive client within that invocation.
import openNext from "./.open-next/worker.js";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { runDeliveryCron } from "./src/server/services/delivery";

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
export default {
  fetch: openNext.fetch,
  async scheduled(_event, env) {
    if (!env.LEARNOS_WEBHOOK_MASTER_KEY) return;
    const client = postgres(env.HYPERDRIVE.connectionString, {
      max: 1, prepare: false, fetch_types: false, connect_timeout: 15,
    });
    try {
      await runDeliveryCron(drizzle(client), env.LEARNOS_WEBHOOK_MASTER_KEY);
    } finally {
      await client.end({ timeout: 3 });
    }
  },
};
