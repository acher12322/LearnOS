import { Suspense } from "react";
import { MobileTerminalView } from "@/components/mobile/mobile-terminal-view";

export default function MobilePage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">加载专注时钟…</p>}>
      <MobileTerminalView />
    </Suspense>
  );
}
