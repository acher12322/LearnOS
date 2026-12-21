import { okResponse } from "@shared/index";
import { handleApiError, resolveBridgeRequest } from "@server/http";
import { getBridgeReminders } from "@server/services/bridge";

export async function GET(request: Request) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  try {
    const url = new URL(request.url);
    const date = url.searchParams.get("date") ?? undefined;
    const format = url.searchParams.get("format") ?? "json";
    const ctx = await resolveBridgeRequest(request, headers);
    const result = await getBridgeReminders(ctx, date);
    if (format === "ics") {
      headers.set("Content-Type", "text/calendar; charset=utf-8");
      headers.set(
        "Content-Disposition",
        `attachment; filename="learnos-${result.date}.ics"`
      );
      return new Response(result.icsContent, { status: 200, headers });
    }
    return Response.json(okResponse(result), { status: 200, headers });
  } catch (error) {
    return handleApiError(error, headers);
  }
}
