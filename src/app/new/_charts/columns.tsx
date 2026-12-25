"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { niceMax } from "../_lib/money";
import { useFormat } from "../_ui/kit";
import { Legend } from "./legend";

export const IN_COLOR = "var(--n-in)";
export const OUT_COLOR = "var(--n-out)";

export type ColumnPair = {
  key: string;
  label: string;
  /** Nome por extenso, para o balão. */
  title?: string;
  in: number;
  out: number;
};

/** Largura reservada para os valores do eixo. */
const AXIS = "3.75rem";

/**
 * Entradas × saídas lado a lado. Com `onSelect`, tocar numa coluna escolhe o
 * período; sem ele, mostra os valores no balão.
 */
export function FlowColumns({
  data,
  selected = null,
  onSelect,
  hidden,
  legend = true,
  height = 150,
}: {
  data: ColumnPair[];
  selected?: string | null;
  onSelect?: (key: string) => void;
  /** Séries desligadas na legenda: "in", "out". */
  hidden?: ReadonlySet<string>;
  legend?: boolean;
  height?: number;
}) {
  const fmt = useFormat();
  const [active, setActive] = useState<number | null>(null);
  const showIn = !hidden?.has("in");
  const showOut = !hidden?.has("out");
  const max = niceMax(
    Math.max(...data.map((d) => Math.max(showIn ? d.in : 0, showOut ? d.out : 0)), 0),
  );
  const h = (v: number) => (v > 0 ? Math.max(3, (v / max) * height) : 0);
  // Um mês tem 31 colunas: só cabem alguns rótulos.
  const every = data.length > 12 ? Math.ceil(data.length / 7) : 1;
  const tip = active === null ? null : data[active];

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
              <span className="-mt-4 whitespace-nowrap text-[11px] text-n-ink-2">{v > 0 && fmt.compact(v)}</span>
            </div>
          ))}
        </div>
        <div className="flex" style={{ paddingLeft: AXIS }}>
          {data.map((d, i) => (
            <button
              key={d.key}
              type="button"
              onClick={() => (onSelect ? onSelect(d.key) : setActive(active === i ? null : i))}
              onPointerEnter={(e) => e.pointerType === "mouse" && setActive(i)}
              onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
              onBlur={() => setActive(null)}
              aria-pressed={onSelect ? selected === d.key : undefined}
              aria-label={`${d.title ?? d.label}: entrou ${fmt.brl(d.in)}, saiu ${fmt.brl(d.out)}`}
              className={cn(
                "group relative z-[1] min-w-0 flex-1 rounded-xl transition",
                selected !== null && selected !== d.key && "opacity-40 hover:opacity-70",
                active === i && "bg-n-ink/5",
              )}
            >
              <span
                className={cn("flex items-end justify-center", data.length > 20 ? "gap-px px-px" : "gap-0.5 px-[8%]")}
                style={{ height }}
              >
                {showIn && (
                  <span
                    className="w-full max-w-3 rounded-t"
                    style={{ height: h(d.in), background: IN_COLOR }}
                  />
                )}
                {showOut && (
                  <span
                    className="w-full max-w-3 rounded-t"
                    style={{ height: h(d.out), background: OUT_COLOR }}
                  />
                )}
              </span>
              <span
                className={cn(
                  "relative mt-2 block h-4 text-[11px]",
                  selected === d.key || active === i ? "font-semibold text-n-ink" : "text-n-ink-2",
                )}
              >
                {i % every === 0 && (
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{d.label}</span>
                )}
              </span>
            </button>
          ))}
        </div>
        {tip && active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute bottom-full z-10 mb-1 w-max -translate-x-1/2 rounded-xl bg-n-night px-3 py-2 text-[13px] text-white"
            style={{
              left: `clamp(5.5rem, calc(${AXIS} + (100% - ${AXIS}) * ${(active + 0.5) / data.length}), calc(100% - 5.5rem))`,
            }}
          >
            <p className="mb-0.5 text-white/70">{tip.title ?? tip.label}</p>
            {showIn && <p className="font-medium">Entrou {fmt.brl(tip.in)}</p>}
            {showOut && <p className="font-medium">Saiu {fmt.brl(tip.out)}</p>}
          </div>
        )}
      </div>
      {legend && (
        <Legend
          className="mt-3"
          items={[
            { label: "Entrou", color: IN_COLOR },
            { label: "Saiu", color: OUT_COLOR },
          ]}
        />
      )}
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
          {/* Duas linhas: em telas estreitas o "R$" fica em cima do número. */}
          <span className="flex h-7 items-end text-center text-[12px] leading-[14px] text-n-ink-2">
            {d.value > 0 ? fmt.compact(d.value) : "–"}
          </span>
          <span className="flex h-28 w-full max-w-12 items-end overflow-hidden rounded-xl bg-n-accent-soft">
            <span
              className={cn("w-full rounded-xl", d.highlight ? "bg-n-solid" : "bg-n-accent")}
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
