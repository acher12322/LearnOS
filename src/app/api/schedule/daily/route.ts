import { api } from "@server/http";
import { getDailySchedule } from "@server/services/tasks";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function GET(request: Request) {
  return api(request, (ctx) => {
    const date = new URL(request.url).searchParams.get("date") ?? todayIso();
    return getDailySchedule(ctx, date);
  });
}
