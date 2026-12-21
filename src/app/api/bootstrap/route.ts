import { api } from "@server/http";
import { listCourses } from "@server/services/courses";
import { listDomains } from "@server/services/domains";
import { listGoals } from "@server/services/goals";
import { listTasks } from "@server/services/tasks";

/**
 * Single-roundtrip client bootstrap endpoint:
 * Authenticates once and fetches domains, goal tree, fixed schedule blocks, and tasks in parallel.
 */
export async function GET(request: Request) {
  return api(request, async (ctx) => {
    const [domains, goalsTree, courses, tasks] = await Promise.all([
      listDomains(ctx),
      listGoals(ctx, new URLSearchParams({ tree: "true" })),
      listCourses(ctx),
      listTasks(ctx),
    ]);
    return {
      auth: ctx.auth,
      domains,
      goalsTree,
      courses,
      tasks,
    };
  });
}
