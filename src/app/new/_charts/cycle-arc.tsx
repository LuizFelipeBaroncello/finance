"use client";

import { useState } from "react";
import type { ProjectedDay } from "../_lib/free-spending";
import { dayMonth } from "../_lib/periods";
import { BigMoney, useFormat } from "../_ui/kit";

const W = 340;
const H = 196;
const CX = W / 2;
const CY = 178;
const OUTER = 164;
const INNER = 126;

const STATE = {
  calm: { color: "var(--n-m1)", label: "dentro do ritmo" },
  over: { color: "var(--n-m2)", label: "acima do ritmo" },
  today: { color: "var(--color-n-ink)", label: "hoje" },
  future: { color: "var(--n-future)", label: "por vir" },
} as const;

/**
 * O ciclo entre dois aportes, um traço por dia. Laranja marca os dias em que o
 * gasto passou do ritmo planejado. Deslizar sobre o arco mostra o dia.
 */
export function CycleArc({
  days,
  dailyEstimate,
  value,
  caption,
}: {
  days: ProjectedDay[];
  dailyEstimate: number;
  value: number;
  caption: React.ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const fmt = useFormat();
  const n = days.length;
  const step = 180 / Math.max(n, 1);
  // Traço ocupa ~72% do passo; com poucos dias não pode virar um bloco.
  const thickness = Math.min(18, ((Math.PI * INNER) / Math.max(n, 1)) * 0.72);

  const stateOf = (d: ProjectedDay): keyof typeof STATE =>
    d.kind === "future"
      ? "future"
      : d.kind === "today"
        ? "today"
        : d.outflow > dailyEstimate
          ? "over"
          : "calm";

  function scrub(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W - CX;
    const py = CY - ((e.clientY - box.top) / box.height) * H;
    if (Math.hypot(px, py) < INNER - 24) return setActive(null);
    const angle = 180 - (Math.atan2(Math.max(py, 0), px) * 180) / Math.PI;
    setActive(Math.max(0, Math.min(n - 1, Math.floor(angle / step))));
  }

  const day = active === null ? null : days[active];

  return (
    <div className="relative mx-auto w-full max-w-[360px]">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full touch-pan-y select-none"
        role="img"
        aria-label={`Ciclo de ${n} dias: ${days.filter((d) => stateOf(d) === "over").length} dias acima do ritmo`}
        onPointerDown={scrub}
        onPointerMove={scrub}
        onPointerLeave={() => setActive(null)}
        onPointerCancel={() => setActive(null)}
      >
        {days.map((d, i) => {
          const a = ((180 - (i + 0.5) * step) * Math.PI) / 180;
          const outer = active === i ? OUTER + 6 : OUTER;
          const inset = thickness / 2;
          return (
            <line
              key={d.date}
              x1={(CX + Math.cos(a) * (INNER + inset)).toFixed(2)}
              y1={(CY - Math.sin(a) * (INNER + inset)).toFixed(2)}
              x2={(CX + Math.cos(a) * (outer - inset)).toFixed(2)}
              y2={(CY - Math.sin(a) * (outer - inset)).toFixed(2)}
              stroke={STATE[stateOf(d)].color}
              strokeWidth={thickness}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center px-14 text-center">
        {day ? (
          <>
            <p className="text-[14px] text-n-ink-2">
              {day.kind === "future" ? "Previsto em" : "Gasto em"} {dayMonth(day.date)}
            </p>
            <BigMoney value={day.outflow} className="text-[34px] leading-tight" />
            <p className="text-[13px] text-n-ink-2">saldo no dia: {fmt.brl(day.balance)}</p>
          </>
        ) : (
          <>
            <p className="text-[14px] text-n-ink-2">Livre para gastar</p>
            <BigMoney value={value} className="text-[38px] leading-tight" />
            <p className="text-[13px] text-n-ink-2">{caption}</p>
          </>
        )}
      </div>
    </div>
  );
}

export function CycleLegend() {
  return (
    <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] text-n-ink-2">
      {(["calm", "over", "today"] as const).map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className="h-3 w-1.5 rounded-full" style={{ background: STATE[k].color }} />
          {STATE[k].label}
        </span>
      ))}
    </div>
  );
}
