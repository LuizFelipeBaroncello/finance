"use client";

import { cn } from "@/lib/utils";
import { addDays, daysBetween, weekday } from "../_lib/periods";

const HEAD = ["D", "S", "T", "Q", "Q", "S", "S"];

export type DayCell = {
  background: string;
  color?: string;
  text?: string;
  title: string;
};

/** Mês em grade; cada tela decide cor e texto do dia. */
export function MonthGrid({
  from,
  to,
  today,
  cell,
  selected,
  onSelect,
}: {
  from: string;
  to: string;
  today: string;
  cell: (date: string) => DayCell | null;
  selected?: string | null;
  onSelect?: (date: string) => void;
}) {
  const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
  return (
    <div className="grid grid-cols-7 gap-1">
      {HEAD.map((d, i) => (
        <span key={i} className="pb-1 text-center text-[12px] text-n-ink-2" aria-hidden>
          {d}
        </span>
      ))}
      {Array.from({ length: weekday(from) }, (_, i) => (
        <span key={`blank-${i}`} />
      ))}
      {days.map((date) => {
        const c = cell(date);
        return (
          <button
            key={date}
            type="button"
            disabled={!c || !onSelect}
            onClick={() => onSelect?.(date)}
            title={c?.title}
            aria-label={c?.title ?? date}
            aria-pressed={selected === date}
            className={cn(
              "flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[13px] font-medium leading-none transition",
              !c && "text-n-ink-3",
              selected === date && "ring-2 ring-n-ink ring-offset-1 ring-offset-n-card",
              date === today && selected !== date && "ring-2 ring-n-accent",
            )}
            style={c ? { background: c.background, color: c.color } : undefined}
          >
            {Number(date.slice(8))}
            {c?.text && <span className="max-w-full px-0.5 text-center text-[10px] font-normal tracking-[-0.03em]">{c.text}</span>}
          </button>
        );
      })}
    </div>
  );
}
