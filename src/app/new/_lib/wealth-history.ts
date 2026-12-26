import { addDays, daysBetween, monthName, periodOf, periodRange, shiftPeriod } from "./periods";
import type { WealthClass } from "./wealth";

/** Um item no dia da foto: valor e quanto custou. */
export type SnapshotItem = { kind: string; id: number; name: string; value: number; cost: number };

export type Snapshot = Record<WealthClass, number> & {
  date: string;
  debts: number;
  /** Aplicado no que está em renda fixa, variável e fundos. */
  invested: number;
  source: "auto" | "manual";
  notes: string;
};

/** Itens de uma foto, buscados à parte: são o grosso do tamanho dela. */
export type SnapshotItems = { date: string; items: SnapshotItem[] };

export const grossOf = (s: Snapshot) => s.fixed + s.variable + s.funds + s.realEstate + s.vehicles;
export const netOf = (s: Snapshot) => grossOf(s) - s.debts;
export const investmentsOf = (s: Snapshot) => s.fixed + s.variable + s.funds;

/** A foto que vale em `date`: a última até aquele dia. `history` vem em ordem de data. */
export function snapshotAt(history: Snapshot[], date: string): Snapshot | null {
  let found: Snapshot | null = null;
  for (const s of history) {
    if (s.date > date) break;
    found = s;
  }
  return found;
}

export type Point = { date: string; snapshot: Snapshot };

/**
 * Pontos igualmente espaçados de `from` a `to`. Sem foto nova o patrimônio não
 * mudou, então cada ponto repete a última. Antes da primeira foto não há ponto.
 */
export function pointsOf(history: Snapshot[], from: string, to: string): Point[] {
  if (history.length === 0) return [];
  const start = from > history[0].date ? from : history[0].date;
  const span = daysBetween(start, to);
  if (span < 0) return [];
  const dates: string[] = [];
  if (span <= 370) {
    const step = span <= 100 ? 1 : 7;
    // Conta de trás para a frente: o último ponto é sempre hoje.
    for (let d = to; d >= start; d = addDays(d, -step)) dates.unshift(d);
    if (dates[0] !== start) dates.unshift(start);
  } else {
    for (let p = periodOf(start, "month"); periodRange(p).to < to; p = shiftPeriod(p, 1)) {
      dates.push(periodRange(p).to);
    }
    dates.push(to);
  }
  return dates.map((date) => ({ date, snapshot: snapshotAt(history, date)! }));
}

export function pointTicks(points: Point[]): { at: number; label: string }[] {
  if (points.length === 0) return [];
  const last = points.length - 1;
  const text = (date: string) =>
    daysBetween(points[0].date, points[last].date) <= 100
      ? `${Number(date.slice(8))} ${monthName(Number(date.slice(5, 7))).slice(0, 3)}`
      : `${monthName(Number(date.slice(5, 7))).slice(0, 3)}/${date.slice(2, 4)}`;
  const at = [...new Set([0, Math.round(last / 3), Math.round((last * 2) / 3), last])];
  return at.map((i) => ({ at: i, label: text(points[i].date) }));
}

export type Growth = {
  since: string;
  start: Snapshot;
  last: Snapshot;
  net: number;
  /** Quanto mudou o patrimônio em relação ao começo; null se começou zerado. */
  ratio: number | null;
};

/** O que mudou de `from` até a última foto; null sem histórico até lá. */
export function growthSince(history: Snapshot[], from: string): Growth | null {
  const last = history[history.length - 1];
  const start = snapshotAt(history, from);
  if (!last || !start || start === last) return null;
  const net = netOf(last) - netOf(start);
  return { since: from, start, last, net, ratio: netOf(start) > 0 ? net / netOf(start) : null };
}

/** Mudança dos investimentos: `gain` é rendimento e `added`, aportes menos resgates. */
export type GainSplit = { gain: number; added: number };

/** Pelos totais das fotos. Serve para registro digitado, que não tem itens. */
export function splitTotals(start: Snapshot, last: Snapshot): GainSplit {
  const added = last.invested - start.invested;
  return { gain: investmentsOf(last) - investmentsOf(start) - added, added };
}

const INVESTMENT_KINDS = new Set(["fixed", "variable", "investment"]);

/**
 * Item a item. O que só aparece na foto final entra inteiro como aporte: o que
 * ele rendeu antes de chegar aqui não é rendimento deste período.
 */
export function splitItems(before: SnapshotItem[], after: SnapshotItem[]): GainSplit {
  const keyOf = (i: SnapshotItem) => `${i.kind}:${i.id}`;
  const old = new Map(before.filter((i) => INVESTMENT_KINDS.has(i.kind)).map((i) => [keyOf(i), i]));
  let gain = 0;
  let added = 0;
  for (const item of after) {
    if (!INVESTMENT_KINDS.has(item.kind)) continue;
    const start = old.get(keyOf(item));
    old.delete(keyOf(item));
    const put = start ? item.cost - start.cost : item.value;
    added += put;
    gain += item.value - (start?.value ?? 0) - put;
  }
  for (const gone of old.values()) added -= gone.value;
  return { gain, added };
}

export type ItemChange = { key: string; kind: string; name: string; before: number; after: number; diff: number };

/** Itens que mais mexeram no patrimônio entre duas fotos; dívida que cai conta a favor. */
export function changesBetween(before: SnapshotItem[], after: SnapshotItem[]): ItemChange[] {
  const keyOf = (i: SnapshotItem) => `${i.kind}:${i.id}`;
  const old = new Map(before.map((i) => [keyOf(i), i]));
  const now = new Map(after.map((i) => [keyOf(i), i]));
  return [...new Set([...old.keys(), ...now.keys()])]
    .map((key) => {
      const a = old.get(key);
      const b = now.get(key);
      const { kind, name } = (b ?? a)!;
      const delta = (b?.value ?? 0) - (a?.value ?? 0);
      return { key, kind, name, before: a?.value ?? 0, after: b?.value ?? 0, diff: kind === "liabilities" ? -delta : delta };
    })
    .filter((c) => Math.abs(c.diff) >= 0.01)
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
}

/** Valor de um item em cada foto em que ele mudou. */
export function itemHistory(shots: SnapshotItems[], kind: string, id: number) {
  const list: { date: string; value: number; cost: number }[] = [];
  for (const { date, items } of shots) {
    const item = items.find((i) => i.kind === kind && i.id === id);
    if (!item) continue;
    const last = list[list.length - 1];
    if (last && last.value === item.value && last.cost === item.cost) continue;
    list.push({ date, value: item.value, cost: item.cost });
  }
  return list;
}

/** Até `max` datas espalhadas pelo histórico, sempre com a primeira e a última. */
export function sampleDates(history: Snapshot[], max: number): string[] {
  const last = history.length - 1;
  if (last < max) return history.map((s) => s.date);
  return Array.from({ length: max }, (_, i) => history[Math.round((i / (max - 1)) * last)].date);
}
