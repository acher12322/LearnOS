import { bridgeApi } from "@server/http";
import { getDailySchedule } from "@server/services/tasks";

import { localClock } from "@server/services/agent-time";

export async function GET(request: Request) {
  return bridgeApi(request, (ctx) => {
    const date = new URL(request.url).searchParams.get("date") ?? localClock().day;
    return getDailySchedule(ctx, date);
  });
}
