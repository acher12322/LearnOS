import { bridgeApi } from "@server/http";
import { getEvents } from "@server/services/events";

export function GET(request: Request) {
  return bridgeApi(request, (ctx) => getEvents(ctx, Object.fromEntries(new URL(request.url).searchParams)));
}
