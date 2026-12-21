import { bridgeApi, readJson, type IdContext } from "@server/http";
import { updateBlock } from "@server/services/blocks";
import { deleteCourse } from "@server/services/courses";

export async function PATCH(request: Request, { params }: IdContext) {
  const { id } = await params;
  return bridgeApi(request, async (ctx) => updateBlock(ctx, id, await readJson(request)));
}

export async function DELETE(request: Request, { params }: IdContext) {
  const { id } = await params;
  return bridgeApi(request, (ctx) => deleteCourse(ctx, id));
}
