import { bridgeApi, readJson } from "@server/http";
import { ingestFromBridge, listBridgeTasks } from "@server/services/bridge";

export async function GET(request: Request) {
  return bridgeApi(request, (ctx) => {
    const sp = new URL(request.url).searchParams;
    return listBridgeTasks(ctx, sp);
  });
}

export async function POST(request: Request) {
  return bridgeApi(
    request,
    async (ctx) => ingestFromBridge(ctx, await readJson(request)),
    201
  );
}
