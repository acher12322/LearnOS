import { bridgeApi } from "@server/http";
import { listDeletedTasks } from "@server/services/tasks";

export function GET(request: Request) {
  return bridgeApi(request, listDeletedTasks);
}
