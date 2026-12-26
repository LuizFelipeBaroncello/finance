import type { Assets } from "../_data/queries";
import { rateText } from "./holdings";
import { brl } from "./money";
import { fullDate } from "./periods";

export type InvestmentGroup = "fixed" | "variable" | "funds";

/** Um investimento em carteira, digitado ou importado, já na mesma forma. */
export type Position = {
  key: string;
  kind: "fixed" | "variable" | "investment";
  id: number;
  group: InvestmentGroup;
  name: string;
  detail: string;
  value: number;
  /** null quando a instituição não informa quanto foi aplicado. */
  invested: number | null;
  /** Ganho em reais; null quando falta o aplicado ou o valor de hoje. */
  gain: number | null;
  /** Rentabilidade do último mês, em %, quando a instituição informa. */
  monthRate: number | null;
  dueDate: string | null;
};

export const GROUP_LABEL: Record<InvestmentGroup, string> = {
  fixed: "Renda fixa",
  variable: "Renda variável",
  funds: "Fundos e previdência",
};

const optional = (v: unknown) => (v === null || v === undefined ? null : Number(v));
type Imported = Assets["investments"][number];

const SUBTYPES: Record<string, string> = {
  TREASURY: "Tesouro Direto", LCI: "LCI", LCA: "LCA", CDB: "CDB", CRI: "CRI", CRA: "CRA", LC: "LC",
  CORPORATE_DEBT: "Debênture", DEBENTURES: "Debênture", STOCK: "Ação", ETF: "ETF", BDR: "BDR",
  REAL_ESTATE_FUND: "FII", DERIVATIVES: "Derivativo", OPTION: "Opção", INVESTMENT_FUND: "Fundo",
  MULTIMARKET_FUND: "Multimercado", FIXED_INCOME_FUND: "Fundo de renda fixa", STOCK_FUND: "Fundo de ações",
  ETF_FUND: "ETF", OFFSHORE_FUND: "Fundo no exterior", FIP_FUND: "FIP", EXCHANGE_FUND: "Fundo cambial",
  FI_INFRA: "FI-Infra", FI_AGRO: "Fiagro", RETIREMENT: "Previdência", STRUCTURED_NOTE: "COE",
};

const pct = (n: number) => `${Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** "110% do CDI", "IPCA + 6,2% ao ano" ou "12% ao ano". */
function importedRate(i: Imported): string | null {
  const fixed = Number(i.fixed_annual_rate ?? 0);
  if (i.rate === null || !i.rate_type) return fixed > 0 ? `${pct(fixed)} ao ano` : null;
  const index = Number(i.rate) === 100 && fixed > 0 ? i.rate_type : `${pct(i.rate)} do ${i.rate_type}`;
  return fixed > 0 ? `${index} + ${pct(fixed)} ao ano` : index;
}

export function importedDetail(i: Imported): string {
  return [
    SUBTYPES[i.subtype ?? ""] ?? i.issuer,
    i.asset_class === "variable" && i.quantity !== null
      ? `${Number(i.quantity).toLocaleString("pt-BR", { maximumFractionDigits: 6 })} cotas`
      : importedRate(i),
    i.due_date ? `vence ${fullDate(i.due_date)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const inWallet = (i: Imported) => !i.is_closed && !i.is_hidden;

/** Cadastros manuais que uma posição importada passou a representar. */
export function replacedIds(a: Assets) {
  const active = a.investments.filter(inWallet);
  return {
    fixed: new Set(active.map((i) => i.replaces_fixed_income_id)),
    variable: new Set(active.map((i) => i.replaces_variable_income_id)),
  };
}

/** Tudo que conta no patrimônio como investimento, do maior para o menor. */
export function positionsOf(a: Assets): Position[] {
  const replaced = replacedIds(a);
  const manual = (value: unknown, invested: unknown) => {
    const cost = Number(invested);
    const now = optional(value);
    return { value: now ?? cost, invested: cost, gain: now === null ? null : now - cost, monthRate: null };
  };
  const list: Position[] = [
    ...a.fixed
      .filter((f) => !f.is_redeemed && !replaced.fixed.has(f.fixed_income_id))
      .map((f) => ({
        key: `fixed:${f.fixed_income_id}`,
        kind: "fixed" as const,
        id: f.fixed_income_id,
        group: "fixed" as const,
        name: f.name,
        detail: [
          rateText(f.rate_type, f.rate_value),
          f.maturity_date && `vence ${fullDate(f.maturity_date)}`,
        ]
          .filter(Boolean)
          .join(" · "),
        ...manual(f.current_value, f.invested_amount),
        dueDate: f.maturity_date?.slice(0, 10) ?? null,
      })),
    ...a.variable
      .filter((v) => !v.is_sold && !replaced.variable.has(v.variable_income_id))
      .map((v) => ({
        key: `variable:${v.variable_income_id}`,
        kind: "variable" as const,
        id: v.variable_income_id,
        group: "variable" as const,
        name: `${v.ticker} · ${v.name}`,
        detail: `${Number(v.quantity).toLocaleString("pt-BR", { maximumFractionDigits: 8 })} × ${brl(Number(v.avg_price))}`,
        ...manual(v.current_value, v.total_invested),
        dueDate: null,
      })),
    ...a.investments.filter(inWallet).map((i) => {
      const invested = optional(i.invested);
      const value = Number(i.balance);
      return {
        key: `investment:${i.investment_id}`,
        kind: "investment" as const,
        id: i.investment_id,
        group: i.asset_class,
        name: i.name,
        detail: importedDetail(i),
        value,
        invested,
        gain: invested === null ? null : value - invested,
        monthRate: optional(i.last_month_rate),
        dueDate: i.due_date,
      };
    }),
  ];
  return list.sort((x, y) => y.value - x.value);
}

export type Yield = {
  value: number;
  /** Base do ganho: só o que tem aplicado e valor de hoje conhecidos. */
  invested: number;
  gain: number;
  /** Quantas posições ficaram fora do ganho por falta de um dos valores. */
  unknown: number;
};

export function yieldOf(positions: Position[]): Yield {
  const known = positions.filter((p) => p.gain !== null);
  return {
    value: positions.reduce((s, p) => s + p.value, 0),
    invested: known.reduce((s, p) => s + (p.invested ?? 0), 0),
    gain: known.reduce((s, p) => s + (p.gain ?? 0), 0),
    unknown: positions.length - known.length,
  };
}

/**
 * Cadastro manual que parece ser a mesma aplicação de uma posição importada:
 * mesmo código na bolsa, ou renda fixa com o mesmo vencimento e valor próximo.
 */
export function twinOf(i: Imported, a: Assets): { kind: "fixed" | "variable"; id: number; name: string } | null {
  const taken = replacedIds(a);
  if (i.asset_class === "variable") {
    const code = (i.code ?? i.name).toUpperCase();
    const twin = a.variable.find(
      (v) =>
        !v.is_sold &&
        !taken.variable.has(v.variable_income_id) &&
        (code === v.ticker.toUpperCase() || i.name.toUpperCase().includes(v.ticker.toUpperCase())),
    );
    return twin ? { kind: "variable", id: twin.variable_income_id, name: twin.ticker } : null;
  }
  const base = Number(i.invested ?? i.balance);
  const twin = a.fixed.find(
    (f) =>
      !f.is_redeemed &&
      !taken.fixed.has(f.fixed_income_id) &&
      Math.abs(Number(f.invested_amount) - base) <= base * 0.02 &&
      (!i.due_date || !f.maturity_date || f.maturity_date.slice(0, 10) === i.due_date),
  );
  return twin ? { kind: "fixed", id: twin.fixed_income_id, name: twin.name } : null;
}
