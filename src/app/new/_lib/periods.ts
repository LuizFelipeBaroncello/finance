import { lastDayOfMonth } from "@/lib/dates";

export type PeriodUnit = "month" | "quarter" | "semester" | "year";

/** Período fechado do calendário. `index` é o mês, trimestre ou semestre (base 1). */
export type Period = { unit: PeriodUnit; year: number; index: number };

export type Range = { from: string; to: string };

const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const WEEKDAYS = [
  "domingo", "segunda-feira", "terça-feira", "quarta-feira",
  "quinta-feira", "sexta-feira", "sábado",
];

const MONTHS_PER_UNIT: Record<PeriodUnit, number> = {
  month: 1,
  quarter: 3,
  semester: 6,
  year: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

export function periodOf(date: string, unit: PeriodUnit): Period {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  return { unit, year, index: Math.floor((month - 1) / MONTHS_PER_UNIT[unit]) + 1 };
}

export function shiftPeriod(p: Period, by: number): Period {
  const perYear = 12 / MONTHS_PER_UNIT[p.unit];
  const absolute = p.year * perYear + (p.index - 1) + by;
  return {
    unit: p.unit,
    year: Math.floor(absolute / perYear),
    index: (((absolute % perYear) + perYear) % perYear) + 1,
  };
}

export function periodRange(p: Period): Range {
  const size = MONTHS_PER_UNIT[p.unit];
  const start = (p.index - 1) * size + 1;
  const end = start + size - 1;
  return {
    from: `${p.year}-${pad(start)}-01`,
    to: `${p.year}-${pad(end)}-${pad(lastDayOfMonth(p.year, end))}`,
  };
}

export function periodLabel(p: Period): string {
  if (p.unit === "month") return `${capitalize(MONTHS[p.index - 1])} ${p.year}`;
  if (p.unit === "quarter") return `${p.index}º tri ${p.year}`;
  if (p.unit === "semester") return `${p.index}º sem ${p.year}`;
  return String(p.year);
}

/** Rótulo curto, para eixos e legendas: "dez/26", "T4/26", "2026". */
export function periodShort(p: Period): string {
  const yy = String(p.year).slice(2);
  if (p.unit === "month") return `${MONTHS[p.index - 1].slice(0, 3)}/${yy}`;
  if (p.unit === "quarter") return `T${p.index}/${yy}`;
  if (p.unit === "semester") return `S${p.index}/${yy}`;
  return String(p.year);
}

const PARAM_LETTER = { quarter: "T", semester: "S" } as const;

/** Forma curta para endereços: "2026-03", "2026-T1", "2026-S2", "2026". */
export function periodParam(p: Period): string {
  if (p.unit === "year") return String(p.year);
  if (p.unit === "month") return `${p.year}-${pad(p.index)}`;
  return `${p.year}-${PARAM_LETTER[p.unit]}${p.index}`;
}

export function parsePeriod(param: string | null): Period | null {
  const m = /^(\d{4})(?:-(?:(0[1-9]|1[0-2])|T([1-4])|S([12])))?$/.exec(param ?? "");
  if (!m) return null;
  const [, year, month, quarter, semester] = m;
  if (month) return { unit: "month", year: Number(year), index: Number(month) };
  if (quarter) return { unit: "quarter", year: Number(year), index: Number(quarter) };
  if (semester) return { unit: "semester", year: Number(year), index: Number(semester) };
  return { unit: "year", year: Number(year), index: 1 };
}

/**
 * Trecho do período `before` comparável com `period`: se `period` ainda está em
 * curso, corta no mesmo número de dias, para não comparar meio mês com um inteiro.
 */
export function comparableRange(period: Period, before: Period, today: string): Range {
  const now = periodRange(period);
  const past = periodRange(before);
  if (today < now.from || today >= now.to) return past;
  const to = addDays(past.from, daysBetween(now.from, today));
  return { from: past.from, to: to < past.to ? to : past.to };
}

/** Os `count` meses que terminam no último mês de `period`. */
export function monthsUpTo(period: Period, count: number): Period[] {
  const last = periodOf(periodRange(period).to, "month");
  return Array.from({ length: count }, (_, i) => shiftPeriod(last, i - count + 1));
}

export function samePeriod(a: Period, b: Period) {
  return a.unit === b.unit && a.year === b.year && a.index === b.index;
}

export function monthName(month: number) {
  return MONTHS[month - 1];
}

export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function toUtc(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(date: string, n: number) {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Dias de `a` até `b`; positivo quando `b` é depois. */
export function daysBetween(a: string, b: string) {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);
}

/** Meses (YYYY-MM) da primeira à última data, inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  for (let m = `${from.slice(0, 7)}-01`; m <= to; m = `${addDays(m, 31).slice(0, 7)}-01`) months.push(m.slice(0, 7));
  return months;
}

export function weekday(date: string) {
  return toUtc(date).getUTCDay();
}

/** "24/12" */
export function dayMonth(date: string) {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** "24/12/2026" */
export function fullDate(date: string) {
  return `${dayMonth(date)}/${date.slice(0, 4)}`;
}

/** "Hoje", "Ontem" ou "Terça-feira, 22 de dezembro". */
export function dayTitle(date: string, today: string) {
  const diff = daysBetween(date, today);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Ontem";
  const base = `${capitalize(WEEKDAYS[weekday(date)])}, ${Number(date.slice(8, 10))} de ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
  return date.slice(0, 4) === today.slice(0, 4) ? base : `${base} de ${date.slice(0, 4)}`;
}
