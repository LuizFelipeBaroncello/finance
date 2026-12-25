"use client";

import { useMemo, useState } from "react";
import { layoutSankey, type Flow, type FlowSort, type SankeyLink, type SankeyNode } from "../_lib/flow";
import { percent } from "../_lib/money";
import type { Period } from "../_lib/periods";
import { useFormat } from "../_ui/kit";
import { StatementLink } from "../_ui/tx-filter";
import { useWidth } from "./use-width";

const BAR = 12;
const TOP = 8;
/** Abaixo disto os nomes se atropelam: no celular o desenho rola de lado. */
const MIN_WIDTH = 830;
/** Espaço dos rótulos: duas linhas à esquerda, uma só à direita. */
const LEFT = 136;
const RIGHT = 276;

const clip = (name: string, max: number) => (name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name);

/** Faixa entre dois nós, com as pontas na horizontal. */
function ribbon(l: SankeyLink, x0: number, x1: number) {
  const mid = (x0 + x1) / 2;
  const [a, b] = [l.y0 + TOP, l.y1 + TOP];
  return `M${x0},${a}C${mid},${a} ${mid},${b} ${x1},${b}V${b + l.height}C${mid},${b + l.height} ${mid},${a + l.height} ${x0},${a + l.height}Z`;
}

/** Entradas → total → macros → categorias. Tocar num nome abre o extrato dele. */
export function SankeyChart({
  flow,
  macros,
  sort,
  period,
}: {
  flow: Flow;
  macros: boolean;
  sort: FlowSort;
  period: Period;
}) {
  const [ref, available] = useWidth();
  const [active, setActive] = useState<string | null>(null);
  const fmt = useFormat();
  const { nodes, links, columns, height } = useMemo(
    () => layoutSankey(flow, { macros, sort, deficitColor: "var(--color-n-orange)" }),
    [flow, macros, sort],
  );

  const width = Math.max(MIN_WIDTH, available);
  const step = (width - LEFT - RIGHT - BAR) / Math.max(1, columns - 1);
  const x = (column: number) => LEFT + column * step;
  const base = Math.max(flow.in, flow.out);
  const lit = (l: SankeyLink) => active === null || l.from === active || l.to === active;

  return (
    <div ref={ref}>
      <div className="n-scroll-x -mx-5 px-5">
        {available > 0 && (
          <svg
            width={width}
            height={height + TOP * 2}
            role="group"
            aria-label={`Fluxo do dinheiro: entrou ${fmt.brl(flow.in)}, saiu ${fmt.brl(flow.out)}`}
            className="block"
          >
            {links.map((l) => (
              <path
                key={l.key}
                d={ribbon(l, x(l.fromColumn) + BAR, x(l.toColumn))}
                fill={l.color}
                opacity={lit(l) ? (active === null ? 0.28 : 0.45) : 0.08}
                className="transition-opacity"
              />
            ))}
            {nodes.map((n) => (
              <Node
                key={n.key}
                node={n}
                x={x(n.column)}
                last={n.column === columns - 1}
                period={period}
                label={`${fmt.brl(n.value)} · ${percent(n.value / base)}`}
                onHover={setActive}
              />
            ))}
          </svg>
        )}
      </div>
      <p className="mt-3 text-[13px] text-n-ink-2">
        <span className="lg:hidden">Arraste para o lado para ver tudo. </span>
        Percentual sobre {flow.left < 0 ? "o total gasto" : "o total que entrou"}. Toque num nome para ver as transações.
      </p>
    </div>
  );
}

function Node({
  node: n,
  x,
  last,
  period,
  label,
  onHover,
}: {
  node: SankeyNode;
  x: number;
  last: boolean;
  period: Period;
  label: string;
  onHover: (key: string | null) => void;
}) {
  const before = n.column === 0;
  const middle = n.y + n.height / 2 + TOP;
  const textX = before ? x - 8 : x + BAR + 8;
  const content = (
    <>
      {/* Alvo de toque maior que o traço. */}
      <rect
        x={before ? 0 : x - 4}
        y={middle - Math.max(12, n.height / 2)}
        width={before ? x + BAR : last ? RIGHT + BAR : 170}
        height={Math.max(24, n.height)}
        fill="transparent"
      />
      <rect x={x} y={n.y + TOP} width={BAR} height={n.height} rx={Math.min(3, n.height / 2)} fill={n.color} />
      <text
        x={textX}
        y={middle}
        dy={last ? "0.34em" : "-0.25em"}
        textAnchor={before ? "end" : "start"}
        // Contorno da cor do cartão: o nome continua legível sobre as faixas.
        className="fill-n-ink stroke-n-card text-[12.5px] font-medium [paint-order:stroke] [stroke-linejoin:round] [stroke-width:4px]"
      >
        {clip(n.name, last ? 23 : 20)}
        <tspan
          x={last ? undefined : textX}
          dx={last ? 6 : undefined}
          dy={last ? undefined : "1.25em"}
          className="fill-n-ink-2 text-[11.5px] font-normal"
        >
          {label}
        </tspan>
      </text>
    </>
  );
  const events = {
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && onHover(n.key),
    onPointerLeave: () => onHover(null),
  };
  const kind = n.kind === "income" ? "credit" : "debit";
  return (
    <g {...events}>
      <title>{`${n.name}: ${label}`}</title>
      {n.ids ? (
        <StatementLink to={{ period, kind, categories: n.ids }} aria-label={`${n.name}: ${label}`}>
          {content}
        </StatementLink>
      ) : (
        content
      )}
    </g>
  );
}
