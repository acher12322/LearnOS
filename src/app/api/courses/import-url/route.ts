import { api, readJson } from "@server/http";
import { importCoursesFromUrlOrText } from "@server/services/courses";

export async function POST(request: Request) {
  return api(
    request,
    async (ctx) => importCoursesFromUrlOrText(ctx, await readJson(request)),
    201
  );
}
