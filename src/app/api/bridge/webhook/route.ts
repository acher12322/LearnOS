import { api, readJson } from "@server/http";
import { requireOwnerRequest, setWebhook, webhookStatus } from "@server/services/webhook";

export function GET(request: Request) {
  return api(request, (ctx) => {
    requireOwnerRequest(request);
    return webhookStatus(ctx);
  });
}

export function PATCH(request: Request) {
  return api(request, async (ctx) => {
    requireOwnerRequest(request);
    return setWebhook(ctx, await readJson(request));
  });
}
