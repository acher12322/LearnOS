import { bridgeApi, type IdContext } from "@server/http";
import { restoreTask } from "@server/services/tasks";

export async function POST(request: Request, { params }: IdContext) {
  return bridgeApi(request, async (ctx) => restoreTask(ctx, (await params).id));
}
