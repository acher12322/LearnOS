import { api, readJson } from "@server/http";
import { createGoal, listGoals } from "@server/services/goals";

export function GET(request: Request) {
  return api(request, (ctx) => listGoals(ctx, new URL(request.url).searchParams));
}

export function POST(request: Request) {
  return api(request, async (ctx) => createGoal(ctx, await readJson(request)), 201);
}
