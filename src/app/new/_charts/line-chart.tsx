"use client";

import { useState } from "react";
import { niceMax, niceSpan } from "../_lib/money";
import { Dot } from "../_ui/category";
import { useFormat } from "../_ui/kit";
import { Legend, LineMark, type Dash } from "./legend";
import { useWidth } from "./use-width";

export type LineSeries = {
  name: string;
  color: string;
  values: number[];
  area?: boolean;
  /** Série de referência (ex.: mês anterior): mais fina e recuada. */
  muted?: boolean;
  dash?: Dash;
  /** A linha principal entre muitas: mais grossa. */
  strong?: boolean;
  /** Recua quando outra linha está em destaque. */
  faded?: boolean;
};

const TOP = 10;
const BOTTOM = 24;
const RIGHT = 8;

export function LineChart({
  series,
  labels,
  ticks,
  height = 190,
  summary,
  threshold,
  legend = true,
  fit = false,
}: {
  series: LineSeries[];
  /** Rótulo de cada posição do eixo X, usado no balão. */
  labels: string[];
  /** Posições do eixo X que recebem texto. */
  ticks: { at: number; label: string }[];
  height?: number;
  /** Descrição do gráfico para leitores de tela. */
  summary: string;
  threshold?: { value: number; label: string };
  /** false quando quem usa já mostra nome e cor de cada série. */
  legend?: boolean;
  /** Aproxima o eixo dos valores quando a variação é pequena perto do total. */
  fit?: boolean;
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const fmt = useFormat();

  const all = series.flatMap((s) => s.values);
  const span = fit && all.length > 0 ? niceSpan(Math.min(...all), Math.max(...all)) : null;
  const max = span ? span[2] : niceMax(Math.max(0, ...all, threshold?.value ?? 0));
  const lowest = Math.min(0, ...all);
  const min = span ? span[0] : lowest < 0 ? -niceMax(-lowest) : 0;
  const count = labels.length;
  // O eixo ocupa só o que o maior rótulo pede ("R$ 850" ou "R$ 12,4 mil").
  const axis = span ?? (min < 0 ? [min, 0, max] : [0, max / 2, max]);
  const gutter = 14 + Math.max(...axis.map((v) => fmt.compact(v).length)) * 5.6;
  const plotW = Math.max(0, width - gutter - RIGHT);
  const plotH = height - TOP - BOTTOM;
  const x = (i: number) => gutter + (count > 1 ? (i / (count - 1)) * plotW : plotW / 2);
  const y = (v: number) => TOP + (1 - (v - min) / (max - min)) * plotH;
  const path = (values: number[]) =>
    values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");

  // Um negativo pequeno ficaria colado no zero: a linha some, a série não.
  const grid = axis.filter((v) => span || v === 0 || Math.abs(y(v) - y(0)) > 14);

  function scrub(e: React.PointerEvent) {
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - box.left - gutter) / Math.max(1, plotW);
    setActive(Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1)))));
  }

  const named = series.length > 1;
  const tipHalf = Math.min(named ? 116 : 76, width / 2);
  const tipLeft = active === null ? 0 : Math.max(tipHalf, Math.min(width - tipHalf, x(active)));

  return (
    <div>
      <div
        ref={ref}
        className="relative touch-pan-y select-none"
        style={{ height }}
        onPointerDown={scrub}
        onPointerMove={scrub}
        onPointerLeave={() => setActive(null)}
        onPointerCancel={() => setActive(null)}
      >
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={summary} className="block">
            {grid.map((v) => (
              <g key={v}>
                <line
                  x1={gutter}
                  x2={width - RIGHT}
                  y1={y(v)}
                  y2={y(v)}
                  stroke={v === 0 ? "var(--n-axis)" : "var(--color-n-line)"}
                />
                <text
                  x={gutter - 8}
                  y={y(v)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-n-ink-2 text-[11px]"
                >
                  {fmt.compact(v)}
                </text>
              </g>
            ))}
            {ticks.map((t) => (
              <text
                key={t.at}
                x={x(t.at)}
                y={height - 6}
                textAnchor={t.at === 0 ? "start" : t.at === count - 1 ? "end" : "middle"}
                className="fill-n-ink-2 text-[11px]"
              >
                {t.label}
              </text>
            ))}
            {threshold && (
              <line
                x1={gutter}
                x2={width - RIGHT}
                y1={y(threshold.value)}
                y2={y(threshold.value)}
                stroke="var(--color-n-ink-2)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
            )}
            {series.map(
              (s) =>
                s.area &&
                // Preenchido só vale a partir do zero: com o eixo aproximado a área mentiria.
                !span &&
                s.values.length > 1 && (
                  <path
                    key={`${s.name}-area`}
                    d={`${path(s.values)}L${x(s.values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`}
                    fill={s.color}
                    opacity={0.1}
                  />
                ),
            )}
            {series.map((s) => (
              <path
                key={s.name}
                d={path(s.values)}
                fill="none"
                stroke={s.color}
                strokeWidth={s.strong ? 3 : 2}
                opacity={s.faded ? 0.18 : undefined}
                strokeLinecap={s.dash ? "butt" : "round"}
                strokeLinejoin="round"
                strokeDasharray={s.dash === "dot" ? "2 3" : s.dash ? "5 3" : undefined}
              />
            ))}
            {active !== null && (
              <line
                x1={x(active)}
                x2={x(active)}
                y1={TOP}
                y2={TOP + plotH}
                stroke="var(--color-n-ink)"
              />
            )}
            {series.map((s) => {
              const last = s.values.length - 1;
              const at = active ?? last;
              if (at < 0 || at > last || s.faded || (active === null && s.muted)) return null;
              return (
                <circle
                  key={s.name}
                  cx={x(at)}
                  cy={y(s.values[at])}
                  r={5}
                  fill={s.color}
                  stroke="var(--color-n-card)"
                  strokeWidth={2}
                />
              );
            })}
          </svg>
        )}
        {active !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl bg-n-night px-3 py-2 text-[13px] text-white"
            style={{ left: tipLeft, maxWidth: tipHalf * 2 }}
          >
            <p className="mb-0.5 text-white/70">{labels[active]}</p>
            {series.map((s) =>
              s.values[active] === undefined ? null : (
                <p key={s.name} className="flex items-center gap-1.5 font-medium">
                  <span className="flex w-3.5 shrink-0 justify-center">
                    {s.dash ? (
                      <LineMark color={s.color} dash={s.dash} />
                    ) : (
                      <Dot color={s.color} className="size-2 ring-1 ring-white/60" />
                    )}
                  </span>
                  {named && <span className="min-w-0 flex-1 truncate font-normal text-white/80">{s.name}</span>}
                  <span className="whitespace-nowrap">{fmt.brl(s.values[active])}</span>
                </p>
              ),
            )}
          </div>
        )}
      </div>
      {legend && (series.length > 1 || threshold) && (
        <Legend
          className="mt-3"
          items={series.map((s) => ({ label: s.name, color: s.color }))}
          extra={threshold && `Tracejado: ${threshold.label}`}
        />
      )}
    </div>
  );
}
