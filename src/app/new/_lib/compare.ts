import { periodRange, samePeriod, shiftPeriod, type Period, type PeriodUnit } from "./periods";

/** Além do principal: um ano de meses. Mais que isso não dá para ler. */
export const MAX_OTHERS = 12;

/** `slot` dá a cor, e por isso não muda quando outro período sai. */
export type Picked = { period: Period; slot: number };

/** `follow` anda junto com o período principal; `picked` fica onde foi escolhido. */
export type Choice =
  | { follow: "previous" | "year"; count: number; unit: PeriodUnit }
  | { picked: Picked[] };

/** `null` é o padrão: só o período anterior. */
export type Saved = Choice | null;

const time = (p: Period) => p.year * 12 + p.index;

/** O que da escolha vale para `base`: comparar um mês com um ano não diz nada. */
export function effective(base: Period, saved: Saved): Choice {
  const previous: Choice = { follow: "previous", count: 1, unit: base.unit };
  if (!saved) return previous;
  if ("follow" in saved) return saved.unit === base.unit ? saved : previous;
  const picked = saved.picked.filter((o) => o.period.unit === base.unit && !samePeriod(o.period, base));
  return picked.length > 0 ? { picked } : previous;
}

/** Os períodos comparados com `base`, do mais novo para o mais antigo; nunca vazio. */
export function othersOf(base: Period, saved: Saved): Picked[] {
  const choice = effective(base, saved);
  if ("follow" in choice) {
    return Array.from({ length: choice.count }, (_, i) => ({
      period: choice.follow === "year" ? { ...base, year: base.year - i - 1 } : shiftPeriod(base, -i - 1),
      slot: i,
    }));
  }
  return [...choice.picked].sort((a, b) => time(b.period) - time(a.period));
}

/** Põe ou tira um período. O último não sai: sem ele não há comparação. */
export function togglePeriod(base: Period, choice: Saved, period: Period): Saved {
  const now = othersOf(base, choice);
  const rest = now.filter((o) => !samePeriod(o.period, period));
  if (rest.length < now.length) return rest.length > 0 ? { picked: rest } : choice;
  if (samePeriod(period, base) || now.length >= MAX_OTHERS) return choice;
  let slot = 0;
  while (now.some((o) => o.slot === slot)) slot += 1;
  return { picked: [...now, { period, slot }] };
}

const COUNTS: Record<PeriodUnit, number[]> = {
  month: [1, 3, 6, 12],
  quarter: [1, 2, 4, 8],
  semester: [1, 2, 4],
  year: [1, 2, 3, 5],
};
const NAMES: Record<PeriodUnit, string> = {
  month: "Mês",
  quarter: "Trimestre",
  semester: "Semestre",
  year: "Ano",
};

/** Atalhos que cabem no histórico; `first` é a data da primeira transação. */
export function presets(base: Period, first: string | null): { label: string; choice: Choice }[] {
  const has = (p: Period) => first !== null && periodRange(p).to >= first;
  const list = COUNTS[base.unit]
    .filter((n) => n === 1 || has(shiftPeriod(base, -n)))
    .map((count) => ({
      label: count === 1 ? `${NAMES[base.unit]} anterior` : `${count} anteriores`,
      choice: { follow: "previous", count, unit: base.unit } as Choice,
    }));
  let years = 0;
  while (years < MAX_OTHERS && has({ ...base, year: base.year - years - 1 })) years += 1;
  if (base.unit !== "year" && years > 0) {
    const same = `Mesmo ${NAMES[base.unit].toLowerCase()}`;
    list.push({
      label: years === 1 ? `${same} de ${base.year - 1}` : `${same} nos últimos ${years} anos`,
      choice: { follow: "year", count: years, unit: base.unit },
    });
  }
  return list;
}

/** Acumulado dia a dia; `open` quando o período ainda não terminou. */
export type Curve = { values: number[]; open: boolean };

/** Quanto cada lado tinha no mesmo dia, se algum ainda está em curso; senão, os totais. */
export function samePoint(base: Curve, other: Curve): [number, number] {
  const days = Math.min(
    base.open ? base.values.length : Infinity,
    other.open ? other.values.length : Infinity,
  );
  const at = (c: Curve) => c.values[Math.min(days, c.values.length) - 1] ?? 0;
  return [at(base), at(other)];
}

/** Média dos outros no mesmo ponto; um em curso só entra se o principal também estiver. */
export function averageOf(base: Curve, others: Curve[]): { value: number; count: number } | null {
  const usable = others.filter((o) => base.open || !o.open);
  if (usable.length === 0) return null;
  const sum = usable.reduce((s, o) => s + samePoint(base, o)[1], 0);
  return { value: sum / usable.length, count: usable.length };
}
