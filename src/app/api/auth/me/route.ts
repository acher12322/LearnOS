import { api } from "@server/http";

export function GET(request: Request) {
  return api(request, ({ auth }) => auth);
}
