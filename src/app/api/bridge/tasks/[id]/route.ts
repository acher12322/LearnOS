import { bridgeApi, readJson, type IdContext } from "@server/http";
import { deleteBridgeTask, updateBridgeTask } from "@server/services/bridge";

export async function PATCH(request: Request, { params }: IdContext) {
  const { id } = await params;
  return bridgeApi(request, async (ctx) => updateBridgeTask(ctx, id, await readJson(request)));
}

export async function DELETE(request: Request, { params }: IdContext) {
  const { id } = await params;
  return bridgeApi(request, (ctx) => deleteBridgeTask(ctx, id));
}
