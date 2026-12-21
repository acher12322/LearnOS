import { api, readJson, type IdContext } from "@server/http";
import { deleteSkill, updateSkill } from "@server/services/skills";

export async function PATCH(request: Request, { params }: IdContext) {
  const { id } = await params;
  return api(request, async (ctx) => updateSkill(ctx, id, await readJson(request)));
}

export async function DELETE(request: Request, { params }: IdContext) {
  const { id } = await params;
  return api(request, (ctx) => deleteSkill(ctx, id));
}
