import type { Assets } from "../_data/queries";
import type { Part } from "../_charts/bars";

/** Cores próprias para o fundo escuro do cartão de patrimônio. */
export const WEALTH_COLORS = {
  fixed: "#7f72f0",
  variable: "#e76624",
  realEstate: "#00a888",
  vehicles: "#d28e05",
};

/** Mesmo critério do dashboard antigo: valor investido e, em bens, a estimativa atual. */
export function wealthSummary(a: Assets) {
  const sum = <T,>(list: T[], pick: (item: T) => number) =>
    list.reduce((total, item) => total + Number(pick(item)), 0);
  const estimated = (x: { current_estimated_value: number | null; purchase_price: number }) =>
    x.current_estimated_value ?? x.purchase_price;

  const fixed = sum(a.fixed.filter((x) => !x.is_redeemed), (x) => x.invested_amount);
  const variable = sum(a.variable.filter((x) => !x.is_sold), (x) => x.total_invested);
  const realEstate = sum(a.realEstate.filter((x) => !x.is_sold), estimated);
  const vehicles = sum(a.vehicles.filter((x) => !x.is_sold), estimated);
  const debts = sum(a.liabilities.filter((x) => !x.is_paid_off), (x) => x.outstanding_balance);
  const total = fixed + variable + realEstate + vehicles;

  const parts: Part[] = [
    { key: "fixed", label: "Renda fixa", value: fixed, color: WEALTH_COLORS.fixed },
    { key: "variable", label: "Renda variável", value: variable, color: WEALTH_COLORS.variable },
    { key: "realEstate", label: "Imóveis", value: realEstate, color: WEALTH_COLORS.realEstate },
    { key: "vehicles", label: "Veículos", value: vehicles, color: WEALTH_COLORS.vehicles },
  ].filter((p) => p.value > 0);

  return { total, debts, net: total - debts, parts };
}
