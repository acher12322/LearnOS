import { api, readJson } from "@server/http";
import { updateProfile } from "@server/services/profile";

export function GET(request: Request) {
  return api(request, ({ auth }) => auth.profile);
}

export function PATCH(request: Request) {
  return api(request, async (ctx) => updateProfile(ctx, await readJson(request)));
}
