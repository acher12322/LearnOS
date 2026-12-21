import { bridgeApi, readJson } from "@server/http";
import { ingestFromBridge } from "@server/services/bridge";

export async function POST(request: Request) {
  return bridgeApi(request, async (ctx) => ingestFromBridge(ctx, await readJson(request)), 201);
}
