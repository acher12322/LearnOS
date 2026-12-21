import { api, readJson, type IdContext } from "@server/http";
import { deleteCourse, updateCourse } from "@server/services/courses";

export async function PATCH(request: Request, { params }: IdContext) {
  const { id } = await params;
  return api(request, async (ctx) => updateCourse(ctx, id, await readJson(request)));
}

export async function DELETE(request: Request, { params }: IdContext) {
  const { id } = await params;
  return api(request, (ctx) => deleteCourse(ctx, id));
}
