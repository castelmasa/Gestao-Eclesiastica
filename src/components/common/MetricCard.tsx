import React from "react";
import { ArrowRight, LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type MetricTone = "neutral" | "blue" | "emerald" | "rose" | "amber" | "violet";

interface MetricCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: React.ReactNode;
  trend?: {
    text: string;
    positive?: boolean;
    negative?: boolean;
  };
  footerLeft?: React.ReactNode;
  actionLabel?: string;
  icon: LucideIcon;
  tone?: MetricTone;
  progress?: number;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

const TONE_STYLES: Record<
  MetricTone,
  {
    iconBox: string;
    valueText: string;
    barFill: string;
    hoverBorder: string;
    activeRing: string;
    actionText: string;
  }
> = {
  neutral: {
    iconBox: "bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-300",
    valueText: "text-foreground",
    barFill: "bg-slate-600 dark:bg-slate-400",
    hoverBorder: "hover:border-slate-400/70 dark:hover:border-slate-600",
    activeRing: "ring-2 ring-primary/30 border-primary/70",
    actionText: "text-foreground",
  },
  blue: {
    iconBox: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
    valueText: "text-foreground",
    barFill: "bg-blue-600 dark:bg-blue-400",
    hoverBorder: "hover:border-blue-400/60 dark:hover:border-blue-700",
    activeRing: "ring-2 ring-blue-500/35 border-blue-500/70",
    actionText: "text-blue-700 dark:text-blue-300",
  },
  emerald: {
    iconBox: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    valueText: "text-emerald-700 dark:text-emerald-400",
    barFill: "bg-emerald-600 dark:bg-emerald-400",
    hoverBorder: "hover:border-emerald-400/60 dark:hover:border-emerald-700",
    activeRing: "ring-2 ring-emerald-500/35 border-emerald-500/70",
    actionText: "text-emerald-700 dark:text-emerald-300",
  },
  rose: {
    iconBox: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
    valueText: "text-rose-700 dark:text-rose-400",
    barFill: "bg-rose-600 dark:bg-rose-400",
    hoverBorder: "hover:border-rose-400/60 dark:hover:border-rose-700",
    activeRing: "ring-2 ring-rose-500/35 border-rose-500/70",
    actionText: "text-rose-700 dark:text-rose-300",
  },
  amber: {
    iconBox: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
    valueText: "text-amber-700 dark:text-amber-400",
    barFill: "bg-amber-500 dark:bg-amber-400",
    hoverBorder: "hover:border-amber-400/60 dark:hover:border-amber-700",
    activeRing: "ring-2 ring-amber-500/35 border-amber-500/70",
    actionText: "text-amber-700 dark:text-amber-300",
  },
  violet: {
    iconBox: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    valueText: "text-indigo-700 dark:text-indigo-300",
    barFill: "bg-indigo-600 dark:bg-indigo-400",
    hoverBorder: "hover:border-indigo-400/60 dark:hover:border-indigo-700",
    activeRing: "ring-2 ring-indigo-500/35 border-indigo-500/70",
    actionText: "text-indigo-700 dark:text-indigo-300",
  },
};

export function MetricCard({
  title,
  value,
  subtitle,
  trend,
  footerLeft,
  actionLabel,
  icon: Icon,
  tone = "neutral",
  progress,
  active = false,
  onClick,
  className,
}: MetricCardProps) {
  const styles = TONE_STYLES[tone];
  const isInteractive = typeof onClick === "function";
  const clampedProgress = typeof progress === "number" ? Math.max(0, Math.min(100, progress)) : null;

  const content = (
    <div className="flex flex-col justify-between h-full gap-3.5 text-left">
      {/* Top row: label + icon */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[12px] font-semibold text-muted-foreground tracking-wide truncate">
            {title}
          </p>
          <div
            className={cn(
              "text-2xl sm:text-[26px] font-bold tracking-tight leading-none font-['Outfit',sans-serif] tabular-nums",
              styles.valueText
            )}
          >
            {value}
          </div>
        </div>

        <div
          className={cn(
            "h-10 w-10 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105",
            styles.iconBox
          )}
        >
          <Icon className="h-5 w-5" strokeWidth={1.9} />
        </div>
      </div>

      {/* Subtitle + optional trend inline */}
      {(subtitle || trend) && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground min-w-0">
          <div className="truncate min-w-0">{subtitle}</div>
          {trend && (
            <span
              className={cn(
                "shrink-0 font-semibold tabular-nums text-[11px]",
                trend.positive
                  ? "text-emerald-600 dark:text-emerald-400"
                  : trend.negative
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-muted-foreground"
              )}
            >
              {trend.text}
            </span>
          )}
        </div>
      )}

      {/* Optional subtle progress bar */}
      {clampedProgress !== null && (
        <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
          <div
            className={cn("h-full rounded-full transition-all duration-500", styles.barFill)}
            style={{ width: `${clampedProgress}%` }}
          />
        </div>
      )}

      {/* Footer divider + contextual interactive cue */}
      {(footerLeft || actionLabel) && (
        <div className="pt-2.5 border-t border-border/60 flex items-center justify-between gap-2 text-[11.5px] mt-auto">
          <span className="text-muted-foreground truncate min-w-0">{footerLeft}</span>
          {actionLabel && (
            <span
              className={cn(
                "inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 transition-transform duration-150 group-hover:translate-x-0.5",
                styles.actionText
              )}
            >
              {actionLabel}
              <ArrowRight className="w-3 h-3" />
            </span>
          )}
        </div>
      )}
    </div>
  );

  const baseClasses = cn(
    "group relative w-full rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs transition-all duration-200",
    isInteractive &&
      `cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${styles.hoverBorder}`,
    active && styles.activeRing,
    className
  );

  if (isInteractive) {
    return (
      <button type="button" onClick={onClick} className={baseClasses}>
        {content}
      </button>
    );
  }

  return <div className={baseClasses}>{content}</div>;
}
