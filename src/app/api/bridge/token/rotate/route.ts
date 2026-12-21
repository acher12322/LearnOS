import { api } from "@server/http";
import { requireOwnerRequest } from "@server/services/webhook";
import { rotateBridgeToken } from "@server/services/bridge";

export async function POST(request: Request) {
  return api(request, (ctx) => {
    requireOwnerRequest(request);
    return rotateBridgeToken(ctx);
  }, 201);
}
