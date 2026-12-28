"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Dot } from "../_ui/category";

export function Legend({
  items,
  extra,
  className,
}: {
  items: { label: string; color: string }[];
  extra?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-n-ink-2", className)}>
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <Dot color={i.color} />
          {i.label}
        </span>
      ))}
      {extra && <span>{extra}</span>}
    </div>
  );
}

/** Traço de uma linha: tracejado e pontilhado separam as que repetem a cor. */
export type Dash = boolean | "dot";

/** Amostra da linha como ela aparece no gráfico. */
export function LineMark({ color, dash, className }: { color: string; dash?: Dash; className?: string }) {
  return (
    <svg width="14" height="4" aria-hidden className={cn("shrink-0", className)}>
      <line
        x1="2"
        x2="12"
        y1="2"
        y2="2"
        stroke={color}
        strokeWidth="4"
        strokeLinecap={dash ? "butt" : "round"}
        strokeDasharray={dash === "dot" ? "2 2" : dash ? "4 2" : undefined}
      />
    </svg>
  );
}

export type LegendItem = { key: string; label: string; color: string; dash?: Dash };

/** Quais séries estão desligadas. Desligar a última religa todas. */
export function useHiddenSeries(keys: string[], initial: string[] = []) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set(initial));
  function toggle(key: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return keys.every((k) => next.has(k)) ? new Set() : next;
    });
  }
  return [hidden, toggle] as const;
}

/** Legenda que liga e desliga séries. */
export function ToggleLegend({
  items,
  hidden,
  onToggle,
  className,
}: {
  items: LegendItem[];
  hidden: ReadonlySet<string>;
  onToggle: (key: string) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label="Séries do gráfico" className={cn("flex flex-wrap gap-1.5", className)}>
      {items.map((i) => {
        const on = !hidden.has(i.key);
        return (
          <button
            key={i.key}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(i.key)}
            className={cn(
              "inline-flex h-9 max-w-full items-center gap-2 rounded-full px-3 text-[13px] font-medium transition active:scale-[0.97]",
              on ? "bg-n-sunk text-n-ink" : "text-n-ink-2 line-through hover:bg-n-sunk",
            )}
          >
            <LineMark color={i.color} dash={i.dash} className={on ? undefined : "opacity-35"} />
            <span className="truncate">{i.label}</span>
          </button>
        );
      })}
    </div>
  );
}
