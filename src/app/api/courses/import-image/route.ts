import { api, readJson } from "@server/http";
import { importCoursesFromImage } from "@server/services/courses";

export async function POST(request: Request) {
  return api(
    request,
    async (ctx) => importCoursesFromImage(ctx, await readJson(request)),
    201
  );
}
