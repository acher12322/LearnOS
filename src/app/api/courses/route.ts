import { api, readJson } from "@server/http";
import { clearAllCourses, createCourse, listCourses } from "@server/services/courses";

export async function GET(request: Request) {
  return api(request, (ctx) => {
    const dayParam = new URL(request.url).searchParams.get("dayOfWeek");
    const day = dayParam ? Number(dayParam) : undefined;
    return listCourses(ctx, Number.isInteger(day) ? day : undefined);
  });
}

export async function POST(request: Request) {
  return api(request, async (ctx) => createCourse(ctx, await readJson(request)), 201);
}

export async function DELETE(request: Request) {
  return api(request, (ctx) => clearAllCourses(ctx));
}
