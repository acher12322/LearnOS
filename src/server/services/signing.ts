import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@server/db/client";
import { bridgeConfigs } from "@server/db/schema";
import { isSafePublicHttpUrl } from "@server/engines/reminders.engine";
import { RequestError } from "./errors";
import { checkInput, digest, latest } from "./journal";

interface SealedKey {
  cipher: string;
  urlHash: string;
  since: string;
}

function master(raw = process.env.LEARNOS_WEBHOOK_MASTER_KEY) {
  const key = Buffer.from(raw ?? "", "base64");
  if (key.length !== 32) throw new RequestError("WEBHOOK_FAILED", "尚未为服务端配置签名保护密钥");
  return key;
}

export function checkWebhookUrl(url: string) {
  checkInput(url);
  if (isSafePublicHttpUrl(url)) {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    const secrets = [...u.searchParams].some(([name]) => /key|token|secret|auth|sign|credential/i.test(name));
    if (u.protocol === "https:" && !u.hash && !secrets && host.includes(".") &&
      !host.includes(":") && !/^[.\d]+$/.test(host) &&
      !/(^|\.)(localhost|local|internal|lan|home|corp|home\.arpa|localdomain)$/.test(host)) return;
  }
  throw new RequestError("VALIDATION_ERROR", "请填写不含账号、密钥和令牌的公网 HTTPS 回调地址");
}

export function seal(userId: string, url: string, key: string, since: string): SealedKey {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master(), nonce);
  cipher.setAAD(Buffer.from(JSON.stringify([userId, url])));
  const data = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
  return {
    cipher: Buffer.concat([nonce, cipher.getAuthTag(), data]).toString("base64"),
    urlHash: digest(url), since,
  };
}

export async function activeHook(db: Database, userId: string, masterKey?: string) {
  const [config] = await db.select({ url: bridgeConfigs.webhookUrl }).from(bridgeConfigs)
    .where(eq(bridgeConfigs.userId, userId));
  if (!config?.url) return null;
  const row = await latest(db, userId, "webhook_vault", userId);
  const sealed = row?.afterState as SealedKey | null;
  if (!sealed?.cipher || sealed.urlHash !== digest(config.url)) return null;
  checkWebhookUrl(config.url);
  const bytes = Buffer.from(sealed.cipher, "base64");
  const dec = createDecipheriv("aes-256-gcm", master(masterKey), bytes.subarray(0, 12));
  dec.setAAD(Buffer.from(JSON.stringify([userId, config.url])));
  dec.setAuthTag(bytes.subarray(12, 28));
  const key = Buffer.concat([dec.update(bytes.subarray(28)), dec.final()]);
  return { url: config.url, generation: row.id, key, since: sealed.since };
}
export type Hook = NonNullable<Awaited<ReturnType<typeof activeHook>>>;

export async function postSigned(hook: Hook, id: string, payload: object, attempt: number) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", hook.key).update(timestamp + "." + body).digest("hex");
  const response = await fetch(hook.url, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
    headers: {
      "Content-Type": "application/json", "X-LearnOS-Event-Id": id, "X-LearnOS-Attempt": String(attempt),
      "X-LearnOS-Timestamp": timestamp, "X-LearnOS-Signature": "sha256=" + signature,
    },
    body,
  });
  await response.body?.cancel().catch(() => undefined);
  return response.status;
}
