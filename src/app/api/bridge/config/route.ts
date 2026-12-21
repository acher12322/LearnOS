import { api, readJson } from "@server/http";
import { requireOwnerRequest } from "@server/services/webhook";
import { getBridgeConfig, updateBridgeConfig } from "@server/services/bridge";

export async function GET(request: Request) {
  return api(request, (ctx) => {
    requireOwnerRequest(request);
    return getBridgeConfig(ctx);
  });
}

export async function PATCH(request: Request) {
  return api(request, async (ctx) => {
    requireOwnerRequest(request);
    return updateBridgeConfig(ctx, await readJson(request));
  });
}
