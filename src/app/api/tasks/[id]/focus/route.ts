import { api, readJson, type IdContext } from "@server/http";
import { recordFocus } from "@server/services/tasks";

export async function POST(request: Request, { params }: IdContext) {
  const { id } = await params;
  return api(request, async (ctx) => recordFocus(ctx, id, await readJson(request)));
}
