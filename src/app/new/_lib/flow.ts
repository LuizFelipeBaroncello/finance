import { NO_CATEGORY, sumByCategory } from "./stats";
import type { Tx } from "./types";

/* ── De onde veio e para onde foi ───────────────────────────────────────── */

export type FlowEntry = { key: string; id: number; name: string; value: number; color: string };

export type FlowGroup = {
  key: string;
  name: string;
  color: string;
  value: number;
  entries: FlowEntry[];
};

export type Flow = {
  income: FlowEntry[];
  /** Despesas por macro, na ordem do cadastro. */
  groups: FlowGroup[];
  in: number;
  out: number;
  /** Positivo sobrou; negativo saiu do saldo. */
  left: number;
};

export type FlowLookup = {
  macros: { id: number; name: string }[];
  macroOf: (categoryId: number) => number | null;
  nameOf: (categoryId: number) => string;
  macroColor: (index: number | undefined) => string;
  incomeColor: string;
  neutral: string;
};

export const TRANSFER_IN = "in:transfer";
export const TRANSFER_OUT = "out:transfer";

const total = (list: { value: number }[]) => list.reduce((s, e) => s + e.value, 0);

/**
 * Entradas e saídas do período, com as despesas agrupadas por macro. Transferência
 * não é renda nem gasto: só entra se pedida, em um grupo próprio, com a direção
 * dada pelo sinal do valor.
 */
export function buildFlow(txs: Tx[], look: FlowLookup, transfers: boolean): Flow {
  const entries = (kind: "credit" | "debit", prefix: string, color: (id: number) => string) =>
    [...sumByCategory(txs, kind)]
      .map(([id, value]) => ({ key: `${prefix}:${id}`, id, name: look.nameOf(id), value, color: color(id) }))
      .sort((a, b) => b.value - a.value);

  const income = entries("credit", "in", () => look.incomeColor);
  const index = new Map(look.macros.map((m, i) => [m.id, i]));
  const macroOf = (id: number) => look.macroOf(id) ?? NO_CATEGORY;
  const spending = entries("debit", "out", (id) => look.macroColor(index.get(macroOf(id))));
  const groups = [...look.macros, { id: NO_CATEGORY, name: "Sem macro" }]
    .map((m) => {
      const mine = spending.filter((e) => macroOf(e.id) === m.id);
      return {
        key: `macro:${m.id}`,
        name: m.name,
        color: look.macroColor(index.get(m.id)),
        value: total(mine),
        entries: mine,
      };
    })
    .filter((g) => g.entries.length > 0);

  if (transfers) {
    const moved = txs.filter((t) => t.type === "transfer");
    const received = moved.filter((t) => t.signed >= 0).reduce((s, t) => s + t.amount, 0);
    const sent = moved.filter((t) => t.signed < 0).reduce((s, t) => s + t.amount, 0);
    if (received > 0) {
      income.push({
        key: TRANSFER_IN,
        id: NO_CATEGORY,
        name: "Transferências recebidas",
        value: received,
        color: look.neutral,
      });
    }
    if (sent > 0) {
      const entry = {
        key: TRANSFER_OUT,
        id: NO_CATEGORY,
        name: "Transferências enviadas",
        value: sent,
        color: look.neutral,
      };
      groups.push({ key: "macro:transfer", name: "Transferências", color: look.neutral, value: sent, entries: [entry] });
    }
  }
  return balance(income, groups);
}

function balance(income: FlowEntry[], groups: FlowGroup[]): Flow {
  const entradas = total(income);
  const saidas = total(groups);
  return { income, groups, in: entradas, out: saidas, left: entradas - saidas };
}

/** O mesmo fluxo sem as categorias desligadas; os totais acompanham. */
export function withoutHidden(flow: Flow, hidden: ReadonlySet<string>): Flow {
  const groups = flow.groups
    .map((g) => {
      const entries = g.entries.filter((e) => !hidden.has(e.key));
      return { ...g, entries, value: total(entries) };
    })
    .filter((g) => g.entries.length > 0);
  return balance(
    flow.income.filter((e) => !hidden.has(e.key)),
    groups,
  );
}

export type FlowSort = "default" | "desc" | "asc";

/* ── Desenho do fluxo ───────────────────────────────────────────────────── */

export type SankeyNode = {
  key: string;
  name: string;
  value: number;
  color: string;
  kind: "income" | "deficit" | "hub" | "macro" | "category" | "leftover";
  column: number;
  y: number;
  height: number;
  /** Categorias que explicam o valor; null quando é só uma conta (total, sobra). */
  ids: number[] | null;
};

export type SankeyLink = {
  key: string;
  from: string;
  to: string;
  color: string;
  fromColumn: number;
  toColumn: number;
  /** Topo da faixa em cada ponta. */
  y0: number;
  y1: number;
  height: number;
};

/** Espaço mínimo de um nó: categorias têm rótulo de uma linha, os demais de duas. */
const SLOT = 24;
const SLOT_TWO_LINES = 34;
const GROUP_GAP = 10;
const FLOW_HEIGHT = 420;

type Draft = Omit<SankeyNode, "y" | "height" | "column"> & { gapBefore?: number };

/**
 * Entradas → total → macros → categorias. As colunas já vêm em ordem, então
 * nenhuma faixa cruza outra e o desenho é só empilhar.
 */
export function layoutSankey(
  flow: Flow,
  { macros, sort, deficitColor }: { macros: boolean; sort: FlowSort; deficitColor: string },
): { nodes: SankeyNode[]; links: SankeyLink[]; columns: number; height: number } {
  const hubValue = Math.max(flow.in, flow.out);
  if (hubValue <= 0) return { nodes: [], links: [], columns: 0, height: 0 };
  const scale = FLOW_HEIGHT / hubValue;

  const leaf = (e: FlowEntry): Draft => ({
    key: e.key,
    name: e.name,
    value: e.value,
    color: e.color,
    kind: "category",
    ids: e.key === TRANSFER_OUT ? null : [e.id],
  });
  const leftover: Draft[] =
    flow.left > 0
      ? [{ key: "left", name: "Sobra", value: flow.left, color: flow.income[0]?.color ?? "", kind: "leftover", ids: null }]
      : [];
  const sources: Draft[] = flow.income.map((e) => ({
    ...leaf(e),
    kind: "income",
    ids: e.key === TRANSFER_IN ? null : [e.id],
  }));
  if (flow.left < 0) {
    sources.push({ key: "deficit", name: "Saiu do saldo", value: -flow.left, color: deficitColor, kind: "deficit", ids: null });
  }
  const hub: Draft = {
    key: "hub",
    name: flow.left < 0 ? "Total gasto" : "Total que entrou",
    value: hubValue,
    color: "var(--color-n-ink-2)",
    kind: "hub",
    ids: null,
  };

  const drafts: Draft[][] = [sources, [hub]];
  if (macros) {
    drafts.push([
      ...flow.groups.map(
        (g): Draft => ({
          key: g.key,
          name: g.name,
          value: g.value,
          color: g.color,
          kind: "macro",
          ids: g.key === "macro:transfer" ? null : g.entries.map((e) => e.id),
        }),
      ),
      ...leftover,
    ]);
    drafts.push(
      flow.groups.flatMap((g) => g.entries.map((e, i) => ({ ...leaf(e), gapBefore: i ? 0 : GROUP_GAP }))),
    );
  } else {
    const leaves = flow.groups.flatMap((g) => g.entries);
    if (sort !== "default") {
      const sign = sort === "asc" ? 1 : -1;
      leaves.sort((a, b) => sign * (a.value - b.value));
    }
    drafts.push([...leaves.map(leaf), ...leftover]);
  }

  // Empilha cada coluna e centraliza as menores em relação à mais alta.
  const heightOf = (d: Draft) => Math.max(2, d.value * scale);
  const slotOf = (d: Draft, column: number) =>
    Math.max(column === drafts.length - 1 ? SLOT : SLOT_TWO_LINES, heightOf(d) + 4);
  const columnHeights = drafts.map((list, column) =>
    list.reduce((s, d, i) => s + slotOf(d, column) + (i ? (d.gapBefore ?? 0) : 0), 0),
  );
  const height = Math.max(...columnHeights);
  const nodes: SankeyNode[] = [];
  drafts.forEach((list, column) => {
    let y = (height - columnHeights[column]) / 2;
    list.forEach((d, i) => {
      const h = heightOf(d);
      const slot = slotOf(d, column);
      if (i) y += d.gapBefore ?? 0;
      const { key, name, value, color, kind, ids } = d;
      nodes.push({ key, name, value, color, kind, ids, column, y: y + (slot - h) / 2, height: h });
      y += slot;
    });
  });

  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const used = new Map<string, number>();
  const links: SankeyLink[] = [];
  const connect = (from: string, to: string, value: number, color: string) => {
    const a = byKey.get(from)!;
    const b = byKey.get(to)!;
    const outKey = `${from}>`;
    const inKey = `>${to}`;
    const y0 = a.y + (used.get(outKey) ?? 0);
    const y1 = b.y + (used.get(inKey) ?? 0);
    const h = value * scale;
    used.set(outKey, (used.get(outKey) ?? 0) + h);
    used.set(inKey, (used.get(inKey) ?? 0) + h);
    links.push({
      key: `${from}>${to}`,
      from,
      to,
      color,
      fromColumn: a.column,
      toColumn: b.column,
      y0,
      y1,
      height: Math.max(1, h),
    });
  };
  for (const s of drafts[0]) connect(s.key, "hub", s.value, s.color);
  for (const d of drafts[2]) connect("hub", d.key, d.value, d.color);
  if (macros) {
    for (const g of flow.groups) for (const e of g.entries) connect(g.key, e.key, e.value, e.color);
  }
  return { nodes, links, columns: drafts.length, height };
}

/* ── Desenho do mapa ────────────────────────────────────────────────────── */

export type Rect = { x: number; y: number; w: number; h: number };

/** Pior proporção de uma fileira: quanto mais perto de 1, mais quadrada. */
function worstRatio(row: number[], side: number) {
  const s = row.reduce((a, b) => a + b, 0);
  return Math.max((side * side * Math.max(...row)) / (s * s), (s * s) / (side * side * Math.min(...row)));
}

/**
 * Mapa "squarified" (Bruls et al.): área proporcional ao valor, blocos o mais
 * quadrados possível. Os itens vão do maior para o menor.
 */
export function squarify<T extends { value: number }>(items: T[], rect: Rect): (T & Rect)[] {
  const list = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const sum = total(list);
  if (sum <= 0 || rect.w <= 0 || rect.h <= 0) return [];
  const areas = list.map((i) => (i.value * rect.w * rect.h) / sum);
  const out: (T & Rect)[] = [];
  let { x, y, w, h } = rect;
  for (let start = 0; start < list.length; ) {
    const side = Math.min(w, h);
    let end = start + 1;
    while (
      end < list.length &&
      worstRatio(areas.slice(start, end + 1), side) <= worstRatio(areas.slice(start, end), side)
    ) {
      end++;
    }
    const row = areas.slice(start, end);
    // A fileira ocupa o lado menor inteiro e avança pelo maior.
    const depth = row.reduce((a, b) => a + b, 0) / side;
    let along = 0;
    row.forEach((area, i) => {
      const length = area / depth;
      out.push({
        ...list[start + i],
        ...(w >= h
          ? { x, y: y + along, w: depth, h: length }
          : { x: x + along, y, w: length, h: depth }),
      });
      along += length;
    });
    if (w >= h) {
      x += depth;
      w -= depth;
    } else {
      y += depth;
      h -= depth;
    }
    start = end;
  }
  return out;
}
