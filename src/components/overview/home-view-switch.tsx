"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Smartphone } from "lucide-react";
import { MobileHomeView } from "@/components/mobile/mobile-home-view";
import { OverviewView } from "@/components/overview/overview-view";

export function HomeViewSwitch() {
  const query = useSearchParams();
  const forceDesktop = query.get("view") === "desktop";
  const [isMobileViewport, setIsMobileViewport] = useState<boolean | null>(null);
  const [standbyOpen, setStandbyOpen] = useState(false);

  useEffect(() => {
    // StandBy is a responsive portal owned by the current clock. Switching
    // the underlying home tree on rotation would destroy that same clock.
    // Re-evaluate the viewport immediately on exit instead.
    if (standbyOpen) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [standbyOpen]);

  if (forceDesktop) {
    return (
      <>
        <div className="mb-3 flex items-center justify-between rounded-2xl border border-primary/25 bg-accent/65 px-3.5 py-2 text-xs md:hidden">
          <span className="font-medium text-foreground">当前为桌面完整视图</span>
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 font-semibold text-primary-foreground"
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>返回手机简洁版</span>
          </Link>
        </div>
        <OverviewView />
      </>
    );
  }

  // Avoid hydration flicker: render lightweight matching skeleton for the single pre-mount frame
  if (isMobileViewport === null) {
    return (
      <div className="space-y-3 py-2">
        <div className="h-16 animate-pulse rounded-2xl bg-card/70" />
        <div className="h-10 animate-pulse rounded-2xl bg-card/55" />
        <div className="h-36 animate-pulse rounded-2xl bg-card/50" />
      </div>
    );
  }

  return isMobileViewport
    ? <MobileHomeView onStandbyChange={setStandbyOpen} />
    : <OverviewView onStandbyChange={setStandbyOpen} />;
}
