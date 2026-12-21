import { api, readJson } from "@server/http";
import { createSkill, listSkills } from "@server/services/skills";

export async function GET(request: Request) {
  return api(request, (ctx) => listSkills(ctx));
}

export async function POST(request: Request) {
  return api(request, async (ctx) => createSkill(ctx, await readJson(request)), 201);
}
