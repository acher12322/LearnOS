"use client";

import React from "react";
import { MiniCompanionCard } from "@/components/focus/mini-companion-card";
import { useLearnOS } from "@/components/providers/learnos-provider";

export default function MiniCompanionPage() {
  const { theme, toggleTheme } = useLearnOS();

  return (
    <div className="learnos-mini-root h-dvh w-screen overflow-hidden bg-background">
      <MiniCompanionCard
        mode="standalone"
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    </div>
  );
}
