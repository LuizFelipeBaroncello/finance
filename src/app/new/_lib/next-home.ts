import { findMaxPrice, type Evaluation, type Position, type RuleId, type RuleStatus, type Scenario } from "@/lib/housing/engine";
import { SALARY_CATEGORY_ID, type HistoryTx } from "@/lib/housing/history";
import { buildScenario, toFlows, type HousingSettings } from "@/lib/housing/settings";
import { normalizeText } from "@/lib/transactions/rules";
import type { Assets } from "../_data/queries";
import { positionsOf } from "./investments";
import type { Category, Tx } from "./types";

export type HomePosition = Required<Position>;

const isFgts = (name: string) => /fgts/i.test(name);

/**
 * Quanto a pessoa tem para a troca, direto do patrimônio de agora. Fundo casa e
 * reserva são escolhas dela, então vêm do que já estava salvo. Sem reserva
 * escolhida, sugere toda a renda fixa.
 */
export function positionFromWealth(a: Assets, houseFund = 0, reserve?: number): HomePosition {
  const sum = <T,>(list: T[], pick: (item: T) => number) => list.reduce((s, x) => s + Number(pick(x)), 0);
  const estimated = (x: { current_estimated_value: number | null; purchase_price: number }) =>
    x.current_estimated_value ?? x.purchase_price;
  const positions = positionsOf(a);
  const fgts = positions.filter((p) => isFgts(p.name));
  const rest = positions.filter((p) => !isFgts(p.name));
  const homes = a.realEstate.filter((r) => !r.is_sold);
  const ids = new Set(homes.map((h) => h.real_estate_id));
  // O fundo casa sai do que está investido: contar nos dois lugares dobraria.
  const fund = Math.min(houseFund, sum(rest, (p) => p.value));
  const invested = sum(rest, (p) => p.value) - fund;
  return {
    invested,
    houseFund: fund,
    liquidReserve: Math.min(invested, reserve ?? sum(rest.filter((p) => p.group === "fixed"), (p) => p.value)),
    currentHomeValue: sum(homes, estimated),
    currentHomeDebt: sum(
      a.liabilities.filter((l) => !l.is_paid_off && l.real_estate_id !== null && ids.has(l.real_estate_id)),
      (l) => l.outstanding_balance,
    ),
    carValue: sum(a.vehicles.filter((v) => !v.is_sold), estimated),
    fgtsBalance: sum(fgts, (p) => p.value),
  };
}

/** Reserva é escolha da pessoa; o resto vem do patrimônio e pode ter mudado. */
export function positionChanged(saved: HomePosition, now: HomePosition): boolean {
  const far = (a: number, b: number) => Math.abs(a - b) > Math.max(100, Math.abs(a) * 0.01);
  return (
    far(saved.invested + saved.houseFund, now.invested + now.houseFund) ||
    far(saved.currentHomeValue, now.currentHomeValue) ||
    far(saved.currentHomeDebt, now.currentHomeDebt) ||
    far(saved.carValue, now.carValue) ||
    far(saved.fgtsBalance, now.fgtsBalance)
  );
}

/** Extrato no formato do motor, que reconhece o salário por um id fixo de categoria. */
export function toHistoryTxs(txs: Tx[], categories: Category[]): HistoryTx[] {
  const salary = new Set(
    categories.filter((c) => c.type === "credit" && normalizeText(c.name) === "salario").map((c) => c.id),
  );
  return txs.map((t) => {
    const id = t.categoryIds[0] ?? null;
    return {
      trans_id: t.id,
      date: t.date,
      amount: t.amount,
      type: t.type,
      category_id: id !== null && salary.has(id) ? SALARY_CATEGORY_ID : id,
      description: t.description,
    };
  });
}

/** O que segura o preço, em palavras. */
export const LIMIT_TEXT: Record<RuleId, string> = {
  r1_budget: "o custo da casa por mês",
  r2_invested: "o quanto você quer manter investido",
  r3_term: "o prazo para quitar",
  r4_reserve: "a reserva de emergência",
  bank_ltv: "a entrada mínima do banco",
  bank_dti: "a parcela máxima do banco",
};

export function limitText(ids: RuleId[]): string {
  const texts = ids.map((id) => LIMIT_TEXT[id]);
  return texts.length < 2 ? (texts[0] ?? "") : `${texts.slice(0, -1).join(", ")} e ${texts[texts.length - 1]}`;
}

/** Valor atual e limite de cada regra, para comparar lado a lado. */
export function ruleNumbers(
  rule: RuleStatus,
  ev: Evaluation,
  s: HousingSettings,
): { title: string; have: number; limit: number; kind: "money" | "ratio" | "months"; atMost: boolean } {
  const installment = Number.isFinite(ev.firstInstallment) ? ev.firstInstallment : 0;
  switch (rule.id) {
    case "r1_budget":
      return {
        title: "Custo por mês cabe no orçamento",
        have: installment + ev.condoIptuMonthly,
        limit: ev.housingBudgetMonthly,
        kind: "money",
        atMost: true,
      };
    case "r2_invested":
      return {
        title: "Continua com dinheiro investido",
        have: ev.investedPctAfter,
        limit: s.investedTargetPct,
        kind: "ratio",
        atMost: false,
      };
    case "r3_term":
      return {
        title: "Quita dentro do prazo",
        have: ev.financed > 0 ? ev.termMonths : 0,
        limit: s.maxTermMonths,
        kind: "months",
        atMost: true,
      };
    case "r4_reserve":
      return {
        title: `Sobra reserva de ${s.reserveMonths} meses`,
        have: ev.reserveAfter,
        limit: ev.reserveRequired,
        kind: "money",
        atMost: false,
      };
    case "bank_ltv":
      return {
        title: "O banco financia essa parte",
        have: ev.price > 0 ? ev.financed / ev.price : 0,
        limit: s.ltvMax,
        kind: "ratio",
        atMost: true,
      };
    case "bank_dti":
      return {
        title: "O banco aceita a parcela",
        have: installment,
        limit: s.maxInstallmentGrossPct * s.grossIncomeMonthly,
        kind: "money",
        atMost: true,
      };
  }
}

export type LeverInput = {
  settings: HousingSettings;
  position: HomePosition;
  salary: number;
  spending: number;
  year: number;
  month: number;
};

export type Lever = { key: string; label: string; gain: number };

const EXTRA_SAVED = 50_000;
const LESS_SPENDING = 500;

/** Quanto cada mudança sozinha aumenta o preço que cabe hoje, da maior para a menor. */
export function levers(input: LeverInput, base: number): Lever[] {
  const { settings: s, position: p } = input;
  const maxWith = (over: Partial<LeverInput>) => {
    const i = { ...input, ...over };
    const scenario: Scenario = buildScenario(
      i.settings,
      i.position,
      toFlows(i.settings, i.salary, i.spending),
      i.year,
      i.month,
    );
    return findMaxPrice(scenario).maxPrice;
  };
  const deadline = `${Number(s.payoffDeadline.slice(0, 4)) + 5}${s.payoffDeadline.slice(4)}`;
  const options: (Omit<Lever, "gain"> & { max: () => number })[] = [
    {
      key: "saved",
      label: "Juntar mais R$ 50 mil para a casa",
      max: () => maxWith({ position: { ...p, houseFund: p.houseFund + EXTRA_SAVED } }),
    },
    {
      key: "spending",
      label: "Gastar R$ 500 a menos por mês",
      max: () => maxWith({ spending: Math.max(0, input.spending - LESS_SPENDING) }),
    },
    { key: "term", label: "Quitar 5 anos mais tarde", max: () => maxWith({ settings: { ...s, payoffDeadline: deadline } }) },
    {
      key: "interest",
      label: "Conseguir juros 0,1 ponto menores ao mês",
      max: () => maxWith({ settings: { ...s, interestMonthly: Math.max(0, s.interestMonthly - 0.001) } }),
    },
    {
      key: "reserve",
      label: "Aceitar reserva 3 meses menor",
      max: () => maxWith({ settings: { ...s, reserveMonths: Math.max(0, s.reserveMonths - 3) } }),
    },
    ...(s.downPaymentSource === "house_fund"
      ? [
          {
            key: "source",
            label: "Usar qualquer investimento na entrada",
            max: () => maxWith({ settings: { ...s, downPaymentSource: "all" as const } }),
          },
        ]
      : []),
  ];
  return options
    .map(({ key, label, max }) => ({ key, label, gain: max() - base }))
    .filter((l) => l.gain >= 1000)
    .sort((a, b) => b.gain - a.gain);
}
