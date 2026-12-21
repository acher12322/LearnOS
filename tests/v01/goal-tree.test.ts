import { describe, expect, it } from "vitest";
import type { Goal } from "@shared/index";
import { buildGoalTree } from "@server/services/goals";

function goal(id: string, parentId: string | null, level: Goal["level"]): Goal {
  return {
    id, parentId, level, title: id, userId: "user", domainId: "domain",
    expectedOutcome: "", acceptanceCriteria: [], targetDate: null,
    progressPct: 0, linkedProjectId: null, status: "active",
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("buildGoalTree", () => {
  it("handles unordered input, multiple roots and siblings without mutating rows", () => {
    const week = goal("w", "y", "week");
    const day = goal("d", "w", "day");
    const year = goal("y", null, "year");
    const month = goal("m", "y", "month");
    const other = goal("b", null, "semester");
    const input = [day, week, other, year, month].map((row) => Object.freeze(row));
    expect(buildGoalTree(input)).toEqual([
      { ...other, children: [] },
      { ...year, children: [
        { ...week, children: [{ ...day, children: [] }] },
        { ...month, children: [] },
      ] },
    ]);
    expect(input.every((row) => !("children" in row))).toBe(true);
  });

  it("retains a filtered subtree when its parent is absent", () => {
    const week = goal("w", "y", "week");
    const day = goal("d", "w", "day");
    expect(buildGoalTree([week, day])).toEqual([{ ...week, children: [{ ...day, children: [] }] }]);
    expect(buildGoalTree([])).toEqual([]);
  });
});
