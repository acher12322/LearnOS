import { api, readJson } from "@server/http";
import { createTask, listTasks } from "@server/services/tasks";

export async function GET(request: Request) {
  return api(request, (ctx) => {
    const date = new URL(request.url).searchParams.get("date") ?? undefined;
    return listTasks(ctx, date);
  });
}

export async function POST(request: Request) {
  return api(request, async (ctx) => createTask(ctx, await readJson(request)), 201);
}
