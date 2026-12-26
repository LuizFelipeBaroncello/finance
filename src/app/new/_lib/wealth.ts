import type { Assets } from "../_data/queries";
import type { Part } from "../_charts/bars";
import { GROUP_LABEL, positionsOf } from "./investments";

/** Cores próprias para o fundo escuro do cartão de patrimônio. */
export const WEALTH_COLORS = {
  fixed: "#7f72f0",
  variable: "#e76624",
  funds: "#3a8fe0",
  realEstate: "#00a888",
  vehicles: "#d28e05",
};

export type WealthClass = keyof typeof WEALTH_COLORS;

export const WEALTH_LABEL: Record<WealthClass, string> = {
  ...GROUP_LABEL,
  realEstate: "Imóveis",
  vehicles: "Veículos",
};

/**
 * Valor de hoje quando existe, senão o investido ou o de compra. As mesmas contas
 * de `finance.take_wealth_snapshot`, que grava o histórico no banco.
 */
export function wealthSummary(a: Assets) {
  const sum = <T,>(list: T[], pick: (item: T) => number) =>
    list.reduce((total, item) => total + Number(pick(item)), 0);
  const estimated = (x: { current_estimated_value: number | null; purchase_price: number }) =>
    x.current_estimated_value ?? x.purchase_price;
  const positions = positionsOf(a);
  const group = (key: "fixed" | "variable" | "funds") =>
    sum(positions.filter((p) => p.group === key), (p) => p.value);

  const values: Record<WealthClass, number> = {
    fixed: group("fixed"),
    variable: group("variable"),
    funds: group("funds"),
    realEstate: sum(a.realEstate.filter((x) => !x.is_sold), estimated),
    vehicles: sum(a.vehicles.filter((x) => !x.is_sold), estimated),
  };
  const debts = sum(a.liabilities.filter((x) => !x.is_paid_off), (x) => x.outstanding_balance);
  const total = Object.values(values).reduce((s, v) => s + v, 0);

  const parts: Part[] = (Object.keys(values) as WealthClass[])
    .map((key) => ({ key, label: WEALTH_LABEL[key], value: values[key], color: WEALTH_COLORS[key] }))
    .filter((p) => p.value > 0);

  return { total, debts, net: total - debts, parts, values };
}
