import { api, readJson } from "@server/http";
import { createDomain, listDomains } from "@server/services/domains";

export function GET(request: Request) {
  return api(request, listDomains);
}

export function POST(request: Request) {
  return api(request, async (ctx) => createDomain(ctx, await readJson(request)), 201);
}
