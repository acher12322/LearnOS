import { api, readJson } from "@server/http";
import { reorderTasks } from "@server/services/tasks";

export async function POST(request: Request) {
  return api(request, async (ctx) => reorderTasks(ctx, await readJson(request)));
}
