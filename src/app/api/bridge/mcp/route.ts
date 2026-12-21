import { z, ZodError } from "zod";
import { handleApiError, requireBridgeToken } from "@server/http";
import { requestOrigin } from "@server/request-origin";
import { RequestError } from "@server/services/errors";
import { callTool, toolList } from "@server/services/mcp-tools";
import type { UserDb } from "@server/services/write";

const protocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26"];
const requestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string().max(256), z.number().int()]).optional(),
  method: z.string().min(1).max(128),
  params: z.record(z.unknown()).optional(),
});
const initSchema = z.object({
  protocolVersion: z.string(),
  capabilities: z.record(z.unknown()),
  clientInfo: z.object({ name: z.string(), version: z.string() }),
});

// Stateless Streamable HTTP. A POST carries one JSON-RPC message. No server
// push or session-specific secrets are needed for Muse's pull-only workflow.
async function rpc(request: Request, ctx: UserDb, headers: Headers) {
  let id: string | number | null = null;
  const fail = (code: number, message: string, status = 200) => Response.json({
    jsonrpc: "2.0", id, error: { code, message },
  }, { headers, status });
  const success = (result: object) => Response.json({ jsonrpc: "2.0", id, result }, { headers });
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return fail(-32600, "Content-Type must be application/json", 415);
  }
  const version = request.headers.get("mcp-protocol-version");
  if (version && !protocolVersions.includes(version)) return fail(-32600, "Unsupported protocol version", 400);
  let raw: unknown;
  try { raw = await request.json(); } catch { return fail(-32700, "Parse error", 400); }
  const msg = requestSchema.safeParse(raw);
  if (!msg.success) return fail(-32600, "Invalid Request", 400);
  const { method, params = {} } = msg.data;
  // A notification has no response. In particular never execute a write
  // masquerading as a notification without a request id.
  if (msg.data.id === undefined) return new Response(null, { status: 202, headers });
  id = msg.data.id;
  try {
    switch (method) {
      case "initialize": {
        const { protocolVersion } = initSchema.parse(params);
        return success({
          protocolVersion: protocolVersions.includes(protocolVersion) ? protocolVersion : protocolVersions[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "learnos-bridge", version: "0.3.1" },
          instructions: "用 events 补拉事件，成功处理后保存 nextCursor。写任务请提供 idempotencyKey。仅由个人 Agent 向用户发出提醒。",
        });
      }
      case "ping": return success({});
      case "tools/list": return success({ tools: toolList });
      case "tools/call": {
        const data = await callTool(ctx, params);
        if (data === null) return fail(-32602, "Unknown tool");
        return success({ structuredContent: data, content: [{ type: "text", text: JSON.stringify(data) }], isError: false });
      }
      default: return fail(-32601, "Method not found");
    }
  } catch (error) {
    if (error instanceof ZodError) {
      const fields = error.issues.slice(0, 5).map((issue) => issue.path.filter((p) =>
        typeof p === "number" || /^[a-zA-Z]{1,40}$/.test(p)).join(".")).filter(Boolean);
      return fail(-32602, "Invalid parameters" + (fields.length ? " (" + fields.join(", ") + ")" : ""));
    }
    if (error instanceof RequestError) {
      return success({ isError: true, content: [{ type: "text", text: error.code + " · " + error.message }] });
    }
    return fail(-32603, "Internal error");
  }
}

async function serve(request: Request) {
  const headers = new Headers({ "Cache-Control": "private, no-store", Vary: "Authorization, Origin" });
  try {
    const origin = request.headers.get("origin");
    if (origin !== null && origin !== requestOrigin(request)) throw new RequestError("FORBIDDEN", "不允许跨站调用");
    const ctx = await requireBridgeToken(request, "mcp");
    if (request.method !== "POST") {
      headers.set("Allow", "POST");
      return new Response(null, { status: 405, headers });
    }
    return await rpc(request, ctx, headers);
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) headers.set("WWW-Authenticate", 'Bearer realm="LearnOS"');
    return handleApiError(error, headers);
  }
}

export { serve as POST, serve as GET, serve as DELETE };
