import { mkdtemp, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { is } from "drizzle-orm";
import { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { afterEach, expect, it, vi } from "vitest";
import { AuthMeResponseSchema, LearningDomainSchema } from "@shared/index";
import { closeDb, getDb } from "@server/db/client";
import { addDomain, api, history, success } from "./helpers";

afterEach(async () => {
  await closeDb();
  vi.unstubAllEnvs();
});

it("chooses the PostgreSQL adapter when a URL is present without opening PGlite", async () => {
  // postgres.js connects lazily. This test needs neither a running server nor credentials.
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/learnos_adapter_test");
  vi.stubEnv("PGLITE_DATA_DIR", "memory://");
  expect(is(await getDb(), PostgresJsDatabase)).toBe(true);
});

it("automatically migrates a fresh nested PGlite directory and persists data across reopen", async () => {
  const parent = await realpath(path.dirname(fileURLToPath(import.meta.url)));
  const temp = await mkdtemp(path.join(parent, ".learnos-test-"));
  try {
    vi.stubEnv("DATABASE_URL", "  ");
    vi.stubEnv("PGLITE_DATA_DIR", path.join(temp, "data", "pglite"));
    vi.stubEnv("AUTH_MODE", undefined);
    vi.stubEnv("LOCAL_DEV_USER_ID", undefined);
    vi.stubEnv("LOCAL_DEV_USER_EMAIL", undefined);
    const auth = await success(api.me(), AuthMeResponseSchema);
    expect(auth).toMatchObject({
      authMode: "local",
      user: { id: "00000000-0000-4000-8000-000000000001", email: "learner@learnos.local" },
    });
    const domain = await addDomain();
    await closeDb();
    expect(await success(api.me(), AuthMeResponseSchema)).toEqual(auth);
    expect(await success(api.domains(), LearningDomainSchema.array())).toEqual([domain]);
    expect(await history(auth.user.id)).toMatchObject([{ afterState: domain }]);
  } finally {
    await closeDb();
    const target = await realpath(temp);
    if (target !== temp || path.dirname(target) !== parent || !path.basename(target).startsWith(".learnos-test-")) {
      throw new Error("Refusing to remove an unexpected test database path");
    }
    await rm(target, { recursive: true, maxRetries: 3 });
  }
}, 60_000);
