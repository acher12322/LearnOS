import { bridgeApi } from "@server/http";
import { getStats } from "@server/services/stats";

export function GET(request: Request) {
  return bridgeApi(request, (ctx) => getStats(ctx, Object.fromEntries(new URL(request.url).searchParams)));
}
