import { api, readJson, type IdContext } from "@server/http";
import { deleteTask, updateTask } from "@server/services/tasks";

export async function PATCH(request: Request, { params }: IdContext) {
  const { id } = await params;
  return api(request, async (ctx) => updateTask(ctx, id, await readJson(request)));
}

export async function DELETE(request: Request, { params }: IdContext) {
  const { id } = await params;
  return api(request, (ctx) => deleteTask(ctx, id));
}
