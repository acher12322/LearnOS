import { bridgeApi, readJson } from "@server/http";
import { createBridgeSkillDraft } from "@server/services/bridge";
import { listSkills } from "@server/services/skills";

export async function GET(request: Request) {
  return bridgeApi(request, async (ctx) => {
    const skills = await listSkills(ctx);
    return { skills };
  });
}

export async function POST(request: Request) {
  return bridgeApi(
    request,
    async (ctx) => createBridgeSkillDraft(ctx, await readJson(request)),
    201
  );
}
