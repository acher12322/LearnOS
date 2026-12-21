import { bridgeApi } from "@server/http";
import { getAudit } from "@server/services/journal";

export function GET(request: Request) {
  return bridgeApi(request, (ctx) => getAudit(ctx, Object.fromEntries(new URL(request.url).searchParams)));
}
