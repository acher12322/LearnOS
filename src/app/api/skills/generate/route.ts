import { api, readJson } from "@server/http";
import { autoGenerateSkill } from "@server/services/skills";

export async function POST(request: Request) {
  return api(request, async (ctx) => autoGenerateSkill(ctx, await readJson(request)));
}
