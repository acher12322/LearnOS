"use client";

import { useCallback, useRef } from "react";
import type { BridgeIngestInput } from "@shared/index";
import { v02Api } from "./v02-api";
import { useLearnOS } from "@/components/providers/learnos-provider";

// Hold the key across network failures. A new, intentional submission after
// success gets a fresh key even if the user pastes the same content again.
export function useBatchIngest() {
  const { setTasks } = useLearnOS();
  const pending = useRef<{ body: string; key: string } | null>(null);
  return useCallback(async (input: Omit<BridgeIngestInput, "idempotencyKey">) => {
    const body = JSON.stringify(input);
    if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    const current = pending.current;
    const result = await v02Api.bridgeIngest({ ...input, idempotencyKey: current.key });
    if (pending.current === current) pending.current = null;
    setTasks((prev) => {
      const seen = new Set(prev.map((t) => t.id));
      return [...prev, ...result.createdTasks.filter((task) => !seen.has(task.id))];
    });
    return result;
  }, [setTasks]);
}
