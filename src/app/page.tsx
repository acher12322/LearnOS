import { Suspense } from "react";
import { HomeViewSwitch } from "@/components/overview/home-view-switch";

export default function HomePage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">加载排期…</p>}>
      <HomeViewSwitch />
    </Suspense>
  );
}
