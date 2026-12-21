import { seedDemo } from "@server/db/seed";
import { api } from "@server/http";

export function POST(request: Request) {
  return api(request, seedDemo);
}
