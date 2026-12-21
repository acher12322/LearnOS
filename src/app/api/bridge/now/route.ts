import { bridgeApi } from "@server/http";
import { getBridgeNow } from "@server/services/bridge";

export async function GET(request: Request) {
  return bridgeApi(request, (ctx) => {
    const sp = new URL(request.url).searchParams;
    return getBridgeNow(ctx, sp.get("date") ?? undefined, sp.get("time") ?? undefined);
  });
}
