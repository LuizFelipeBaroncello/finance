"use client";

import { cn } from "@/lib/utils";
import { niceMax } from "../_lib/money";
import { useFormat } from "../_ui/kit";
import { Legend } from "./line-chart";

export const IN_COLOR = "#12a05c";
export const OUT_COLOR = "#4334e6";

export type ColumnPair = { key: string; label: string; in: number; out: number };

/** Entradas × saídas por mês. Tocar numa coluna seleciona o mês. */
export function FlowColumns({
  data,
  selected,
  onSelect,
  height = 150,
}: {
  data: ColumnPair[];
  selected: string | null;
  onSelect: (key: string) => void;
  height?: number;
}) {
  const fmt = useFormat();
  const max = niceMax(Math.max(...data.map((d) => Math.max(d.in, d.out)), 0));
  const h = (v: number) => (v > 0 ? Math.max(3, (v / max) * height) : 0);
  return (
    <div>
      <div className="relative">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 flex flex-col justify-between"
          style={{ height }}
          aria-hidden
        >
          {[max, max / 2, 0].map((v) => (
            <div key={v} className="flex h-0 items-center gap-2 border-t">
              <span className="-mt-4 text-[11px] text-n-ink-2">{v > 0 && fmt.compact(v)}</span>
            </div>
          ))}
        </div>
        <div className="flex pl-10">
          {data.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => onSelect(d.key)}
              aria-pressed={selected === d.key}
              aria-label={`${d.label}: entrou ${fmt.brl(d.in)}, saiu ${fmt.brl(d.out)}`}
              title={`${d.label}\nEntrou ${fmt.brl(d.in)}\nSaiu ${fmt.brl(d.out)}`}
              className={cn(
                "group relative z-[1] min-w-0 flex-1 rounded-xl transition",
                selected !== null && selected !== d.key && "opacity-40 hover:opacity-70",
              )}
            >
              <span className="flex items-end justify-center gap-0.5" style={{ height }}>
                <span
                  className="w-full max-w-3 rounded-t"
                  style={{ height: h(d.in), background: IN_COLOR }}
                />
                <span
                  className="w-full max-w-3 rounded-t"
                  style={{ height: h(d.out), background: OUT_COLOR }}
                />
              </span>
              <span
                className={cn(
                  "mt-2 block truncate text-center text-[11px]",
                  selected === d.key ? "font-semibold text-n-ink" : "text-n-ink-2",
                )}
              >
                {d.label}
              </span>
            </button>
          ))}
        </div>
      </div>
      <Legend
        className="mt-3"
        items={[
          { label: "Entrou", color: IN_COLOR },
          { label: "Saiu", color: OUT_COLOR },
        ]}
      />
    </div>
  );
}

export type DayBar = { key: string; label: string; value: number; highlight?: boolean };

/** Sete dias sobre trilhos claros; o trilho cheio é o maior dia da semana. */
export function WeekBars({ data }: { data: DayBar[] }) {
  const fmt = useFormat();
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="flex gap-2">
      {data.map((d) => (
        <div
          key={d.key}
          className="flex min-w-0 flex-1 flex-col items-center gap-2"
          title={`${d.label}: ${fmt.brl(d.value)}`}
        >
          <span className="text-[12px] text-n-ink-2">{d.value > 0 ? fmt.compact(d.value) : "–"}</span>
          <span className="flex h-28 w-full max-w-12 items-end overflow-hidden rounded-xl bg-n-accent-soft">
            <span
              className={cn("w-full rounded-xl", d.highlight ? "bg-n-night" : "bg-n-accent")}
              style={{ height: `${d.value > 0 ? Math.max(8, (d.value / max) * 100) : 0}%` }}
            />
          </span>
          <span className={cn("text-[12px]", d.highlight ? "font-semibold" : "text-n-ink-2")}>
            {d.label}
          </span>
        </div>
      ))}
    </div>
  );
}
