import { Suspense } from "react";
import { GoalsTreeView } from "@/components/goals/goals-tree-view";

export default function GoalsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          正在加载 7 级成长目标树...
        </div>
      }
    >
      <GoalsTreeView />
    </Suspense>
  );
}
