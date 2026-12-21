import { bridgeApi, readJson } from "@server/http";
import { createBlock } from "@server/services/blocks";
import { listCourses } from "@server/services/courses";

export async function GET(request: Request) {
  return bridgeApi(request, async (ctx) => {
    const dayParam = new URL(request.url).searchParams.get("dayOfWeek");
    const day = dayParam ? Number(dayParam) : undefined;
    const blocks = await listCourses(ctx, day);
    return { blocks };
  });
}

export async function POST(request: Request) {
  return bridgeApi(request, async (ctx) => createBlock(ctx, await readJson(request)), 201);
}
