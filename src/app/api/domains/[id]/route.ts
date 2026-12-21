import { api, readJson, type IdContext } from "@server/http";
import { deleteDomain, updateDomain } from "@server/services/domains";

export function PATCH(request: Request, { params }: IdContext) {
  return api(request, async (ctx) => updateDomain(ctx, (await params).id, await readJson(request)));
}

export function DELETE(request: Request, { params }: IdContext) {
  return api(request, async (ctx) => deleteDomain(ctx, (await params).id));
}
