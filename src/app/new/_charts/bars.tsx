"use client";

import { cn } from "@/lib/utils";
import { percent } from "../_lib/money";

export type Part = { key: string | number; label: string; value: number; color: string };

/** Composição em uma barra só; os vãos separam as partes. */
export function StackBar({ parts, className }: { parts: Part[]; className?: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return <div className={cn("h-4 rounded-full bg-n-sunk", className)} />;
  return (
    <div
      role="img"
      aria-label={parts.map((p) => `${p.label} ${percent(p.value / total)}`).join(", ")}
      className={cn("flex h-4 gap-0.5 overflow-hidden rounded-full", className)}
    >
      {parts
        .filter((p) => p.value > 0)
        .map((p) => (
          <span
            key={p.key}
            title={`${p.label}: ${percent(p.value / total)}`}
            className="min-w-1"
            style={{ flexGrow: p.value / total, flexBasis: 0, background: p.color }}
          />
        ))}
    </div>
  );
}

/** Medidor com marca opcional de alvo. */
export function Meter({
  ratio,
  color = "var(--color-n-accent)",
  mark,
  label,
  className,
}: {
  ratio: number;
  color?: string;
  /** Posição do alvo, de 0 a 1. */
  mark?: number;
  label: string;
  className?: string;
}) {
  const clamp = (v: number) => Math.max(0, Math.min(1, v)) * 100;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamp(ratio))}
      className={cn("relative h-2.5", className)}
    >
      <div className="absolute inset-0 overflow-hidden rounded-full bg-n-sunk">
        <div
          className="h-full rounded-full transition-[width] duration-500 ease-n"
          style={{ width: `${clamp(ratio)}%`, background: color }}
        />
      </div>
      {mark !== undefined && mark > 0 && (
        <span
          className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-n-ink ring-2 ring-n-card"
          style={{ left: `${clamp(mark)}%` }}
        />
      )}
    </div>
  );
}

/** Anel de progresso para o resumo de metas. */
export function Ring({
  ratio,
  color,
  size = 84,
  label,
  children,
}: {
  ratio: number;
  color: string;
  size?: number;
  label: string;
  children: React.ReactNode;
}) {
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = Math.max(0, Math.min(1, ratio)) * c;
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`color-mix(in srgb, ${color} 20%, var(--color-n-card))`}
          strokeWidth={stroke}
        />
        {filled > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${c}`}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-[16px] font-semibold">
        {children}
      </div>
    </div>
  );
}
