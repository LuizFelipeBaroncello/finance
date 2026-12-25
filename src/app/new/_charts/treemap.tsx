"use client";

import { useMemo } from "react";
import { squarify, type Flow, type Rect } from "../_lib/flow";
import { percent } from "../_lib/money";
import type { Period } from "../_lib/periods";
import { cn } from "@/lib/utils";
import { useFormat } from "../_ui/kit";
import { StatementLink, type StatementTarget } from "../_ui/tx-filter";
import { useWidth } from "./use-width";

type Tile = {
  key: string;
  name: string;
  value: number;
  color: string;
  /** null: não há recorte do extrato que explique o valor (sobra). */
  to: StatementTarget | null;
};
type Group = Tile & { items: Tile[] };

const HEAD = 26;
const GAP = 3;

/** Cada gasto é um bloco com área proporcional ao valor. */
export function TreemapChart({ flow, macros, period }: { flow: Flow; macros: boolean; period: Period }) {
  const [ref, width] = useWidth();
  const fmt = useFormat();
  const height = width < 600 ? 560 : 600;
  const base = Math.max(flow.in, flow.out);

  const groups = useMemo(() => {
    const list: Group[] = flow.groups.map((g) => {
      const items = g.entries.map(
        (e): Tile => ({
          key: e.key,
          name: e.name,
          value: e.value,
          color: e.color,
          to: g.key === "macro:transfer" ? { period, kind: "transfer" } : { period, kind: "debit", categories: [e.id] },
        }),
      );
      return {
        key: g.key,
        name: g.name,
        value: g.value,
        color: g.color,
        to:
          g.key === "macro:transfer"
            ? { period, kind: "transfer" }
            : { period, kind: "debit", categories: g.entries.map((e) => e.id) },
        items,
      };
    });
    if (flow.left > 0) {
      const left: Tile = { key: "left", name: "Sobra", value: flow.left, color: "var(--n-in)", to: null };
      list.push({ ...left, items: [left] });
    }
    // Sem as macros cada categoria é um grupo de um bloco só.
    return macros ? list : list.flatMap((g) => g.items.map((i) => ({ ...i, items: [i] })));
  }, [flow, macros, period]);

  return (
    <div ref={ref}>
      <div className="relative" style={{ height }}>
        {squarify(groups, { x: 0, y: 0, w: width, h: height }).map((g) => {
          // Um grupo de um bloco só já se identifica pelo próprio bloco.
          const titled = macros && g.items.length > 1 && g.h > HEAD * 2 && g.w > 64;
          const head = titled ? HEAD : 0;
          const inner: Rect = { x: g.x, y: g.y + head, w: g.w, h: g.h - head };
          return (
            <div key={g.key}>
              {titled && g.to && (
                <StatementLink
                  to={g.to}
                  className="absolute flex items-center gap-1.5 overflow-hidden px-1 text-[13px]"
                  style={{ left: g.x, top: g.y, width: g.w - GAP, height: HEAD }}
                  title={`${g.name}: ${fmt.brl(g.value)}`}
                >
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: g.color }} />
                  <span className="truncate font-semibold">{g.name}</span>
                  {g.w > 190 && (
                    <span className="ml-auto shrink-0 text-n-ink-2">
                      {fmt.brl(g.value)}
                    </span>
                  )}
                </StatementLink>
              )}
              {squarify(g.items, inner).map((t) => (
                <Block key={t.key} tile={t} share={t.value / base} />
              ))}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[13px] text-n-ink-2">
        Área proporcional ao valor. Percentual sobre {flow.left < 0 ? "o total gasto" : "o total que entrou"}. Toque num
        bloco para ver as transações.
      </p>
    </div>
  );
}

function Block({ tile: t, share }: { tile: Tile & Rect; share: number }) {
  const fmt = useFormat();
  const [w, h] = [t.w - GAP, t.h - GAP];
  if (w < 2 || h < 2) return null;
  const big = w > 120 && h > 70;
  const style = {
    left: t.x,
    top: t.y,
    width: w,
    height: h,
    background: `color-mix(in srgb, ${t.color} 30%, var(--color-n-card))`,
  };
  const className = cn(
    "absolute flex flex-col overflow-hidden rounded-lg text-n-ink transition hover:brightness-95",
    big ? "p-3" : "p-1.5",
  );
  // O nome vem primeiro; valor e percentual entram conforme cabem.
  const content = w > 44 && h > 20 && (
    <>
      <span className={cn("truncate font-medium", big ? "text-[14px]" : "text-[11.5px] leading-tight")}>{t.name}</span>
      {h > 38 && w > 62 && (
        <span className={cn("truncate font-semibold", big ? "text-[16px]" : "text-[11.5px] leading-tight")}>
          {w > 86 ? fmt.brl(t.value) : fmt.compact(t.value)}
        </span>
      )}
      {h > 54 && <span className={cn(big ? "text-[13px]" : "text-[11px] leading-tight", "text-n-ink-2")}>{percent(share)}</span>}
    </>
  );
  const title = `${t.name}: ${fmt.brl(t.value)} (${percent(share)})`;
  return t.to ? (
    <StatementLink to={t.to} title={title} aria-label={title} className={cn(className, "hover:no-underline")} style={style}>
      {content}
    </StatementLink>
  ) : (
    <div title={title} className={className} style={style}>
      {content}
    </div>
  );
}
