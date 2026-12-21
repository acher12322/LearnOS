import { api, readJson, type IdContext } from "@server/http";
import { deleteGoal, updateGoal } from "@server/services/goals";

export function PATCH(request: Request, { params }: IdContext) {
  return api(request, async (ctx) => updateGoal(ctx, (await params).id, await readJson(request)));
}

export function DELETE(request: Request, { params }: IdContext) {
  return api(request, async (ctx) => deleteGoal(ctx, (await params).id));
}
