import { bridgeApi } from "@server/http";
import { getBridgeContext } from "@server/services/bridge";

export async function GET(request: Request) {
  return bridgeApi(request, (ctx) => {
    const sp = new URL(request.url).searchParams;
    const date = sp.get("date") ?? undefined;
    const days = sp.get("days") ? Number(sp.get("days")) : 7;
    return getBridgeContext(ctx, date, Number.isFinite(days) ? days : 7);
  });
}
