import { bridgeApi, readJson } from "@server/http";
import { dispatchBridgeNotify } from "@server/services/bridge";

export async function POST(request: Request) {
  return bridgeApi(request, async (ctx) => dispatchBridgeNotify(ctx, await readJson(request)));
}
