"use client";

import React, { useId } from "react";
import { cn } from "@/lib/utils";

interface LearnOSLogoProps {
  size?: number;
  className?: string;
}

/**
 * Minimalist architectural fine-line LearnOS emblem:
 * Crisp monoline open study book + guiding 4-point prism star + subtle time arc,
 * dynamically colored by the active LearnOS theme gradient.
 */
export function LearnOSLogo({ size = 36, className }: LearnOSLogoProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `learnos-line-grad-${uid}`;
  const arcId = `learnos-arc-grad-${uid}`;

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-card/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:bg-card/85 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
        className
      )}
      style={{ width: size, height: size }}
    >
      <svg
        width={Math.round(size * 0.78)}
        height={Math.round(size * 0.78)}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="5" y1="4" x2="27" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--grad-from)" />
            <stop offset="100%" stopColor="var(--grad-to)" />
          </linearGradient>
          <linearGradient id={arcId} x1="4" y1="6" x2="28" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--grad-from)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--grad-to)" stopOpacity="0.2" />
          </linearGradient>
        </defs>

        {/* Delicate open orbital arc framing the emblem */}
        <path
          d="M27.2 19.2A11.8 11.8 0 0 1 4.8 19.2"
          stroke={`url(#${arcId})`}
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Minimalist curved 4-point guiding AI prism star */}
        <path
          d="M16 3.6C16.35 6.0 17.25 6.9 19.65 7.25C17.25 7.6 16.35 8.5 16 10.9C15.65 8.5 14.75 7.6 12.35 7.25C14.75 6.9 15.65 6.0 16 3.6Z"
          stroke={`url(#${gradId})`}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />

        {/* Crisp fine-line open study book */}
        <path
          d="M6.4 13.4C8.9 12.3 12.6 12.7 16 14.9C19.4 12.7 23.1 12.3 25.6 13.4V23.2C23.1 22.1 19.4 22.5 16 24.6C12.6 22.5 8.9 22.1 6.4 23.2V13.4Z"
          stroke={`url(#${gradId})`}
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Clean center spine + minimal inner page lines */}
        <path
          d="M16 14.9V24.6"
          stroke={`url(#${gradId})`}
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M9.4 16.6C11.0 16.4 12.4 16.7 13.5 17.3M22.6 16.6C21.0 16.4 19.6 16.7 18.5 17.3"
          stroke={`url(#${gradId})`}
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.72"
        />
      </svg>
    </span>
  );
}
