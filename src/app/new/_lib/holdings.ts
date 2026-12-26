import type { RowValues, Table } from "../_data/mutations";
import { brl, parseDecimal } from "./money";
import { fullDate } from "./periods";

/** Tudo que o formulário guarda enquanto a pessoa digita. */
export type Draft = Record<string, string | number | boolean>;

type Option = { value: string; label: string };

export type HoldingField = {
  name: string;
  label: string;
  kind: "text" | "money" | "decimal" | "integer" | "date" | "select" | "toggle" | "institution";
  required?: boolean;
  options?: Option[];
  hint?: string;
  suffix?: string;
  /** Ocupa meia largura, ao lado do próximo campo meio. */
  half?: boolean;
  initial?: string | number | boolean;
  showIf?: (d: Draft) => boolean;
};

export type HoldingKey = "fixed" | "variable" | "realEstate" | "vehicles" | "liabilities";

export type Holding = {
  key: HoldingKey;
  table: Table;
  title: string;
  singular: string;
  /** Coluna que marca o item como encerrado (resgatado, vendido, quitado). */
  closedBy: string;
  closedLabel: string;
  fields: HoldingField[];
  value: (row: RowValues) => number;
  /** Coluna com o valor de hoje, a que muda ao atualizar o patrimônio. */
  current: string;
  detail: (row: RowValues) => string;
  /** Preenche campos calculados quando `changed` muda. */
  derive?: (d: Draft, changed: string) => Draft;
};

const label = (options: Option[], value: unknown) =>
  options.find((o) => o.value === value)?.label ?? String(value ?? "");
const num = (v: unknown) => Number(v ?? 0);
const plain = (v: unknown) => num(v).toLocaleString("pt-BR", { maximumFractionDigits: 8 });

const FIXED_TYPES = [
  { value: "cdb", label: "CDB" },
  { value: "lci", label: "LCI" },
  { value: "lca", label: "LCA" },
  { value: "tesouro_selic", label: "Tesouro Selic" },
  { value: "tesouro_ipca", label: "Tesouro IPCA+" },
  { value: "tesouro_prefixado", label: "Tesouro Prefixado" },
  { value: "debenture", label: "Debênture" },
  { value: "cri", label: "CRI" },
  { value: "cra", label: "CRA" },
  { value: "other", label: "Outro" },
];
const RATES = [
  { value: "pos_cdi", label: "CDI" },
  { value: "pos_selic", label: "Selic" },
  { value: "pre_ipca", label: "IPCA+" },
  { value: "pos_ipca", label: "IPCA" },
  { value: "pre", label: "Prefixado" },
];
const ASSETS = [
  { value: "stock", label: "Ação" },
  { value: "fii", label: "FII" },
  { value: "etf", label: "ETF" },
  { value: "bdr", label: "BDR" },
  { value: "crypto", label: "Cripto" },
  { value: "other", label: "Outro" },
];
const PROPERTIES = [
  { value: "apartment", label: "Apartamento" },
  { value: "house", label: "Casa" },
  { value: "land", label: "Terreno" },
  { value: "commercial", label: "Comercial" },
  { value: "other", label: "Outro" },
];
const VEHICLES = [
  { value: "car", label: "Carro" },
  { value: "motorcycle", label: "Moto" },
  { value: "truck", label: "Caminhão" },
  { value: "other", label: "Outro" },
];
const DEBTS = [
  { value: "mortgage", label: "Financiamento imobiliário" },
  { value: "vehicle_loan", label: "Financiamento de veículo" },
  { value: "personal_loan", label: "Empréstimo pessoal" },
  { value: "credit_card", label: "Cartão de crédito" },
  { value: "student_loan", label: "Crédito estudantil" },
  { value: "other", label: "Outra" },
];

/** "110% do CDI", "IPCA + 6,2%", "12,5% ao ano". */
export function rateText(type: unknown, value: unknown) {
  const v = plain(value);
  if (type === "pre") return `${v}% ao ano`;
  if (type === "pre_ipca") return `IPCA + ${v}%`;
  return `${v}% ${type === "pos_ipca" ? "do IPCA" : type === "pos_selic" ? "da Selic" : "do CDI"}`;
}

const NAME: HoldingField = { name: "name", label: "Nome", kind: "text", required: true };
const NOTES: HoldingField = { name: "notes", label: "Observações", kind: "text" };
const INSTITUTION: HoldingField = { name: "institution_id", label: "Instituição", kind: "institution" };
const sold = (d: Draft) => d.is_sold === true;
const SOLD: HoldingField[] = [
  { name: "is_sold", label: "Já vendi", kind: "toggle" },
  { name: "sell_date", label: "Data da venda", kind: "date", half: true, showIf: sold },
  { name: "sell_price", label: "Valor da venda", kind: "money", half: true, showIf: sold },
];
const estimated = (r: RowValues) => num(r.current_estimated_value ?? r.purchase_price);
const sinceBought = (r: RowValues) => {
  const gain = num(r.current_estimated_value ?? r.purchase_price) - num(r.purchase_price);
  if (gain === 0) return `comprado em ${fullDate(String(r.purchase_date))}`;
  return `${gain > 0 ? "valorizou" : "perdeu"} ${brl(Math.abs(gain))}`;
};

export const HOLDINGS: Holding[] = [
  {
    key: "fixed",
    table: "fixed_income",
    title: "Renda fixa",
    singular: "Novo título",
    closedBy: "is_redeemed",
    closedLabel: "resgatados",
    value: (r) =>
      num(r.is_redeemed ? (r.redemption_amount ?? r.invested_amount) : (r.current_value ?? r.invested_amount)),
    current: "current_value",
    detail: (r) =>
      [
        rateText(r.rate_type, r.rate_value),
        r.maturity_date ? `vence ${fullDate(String(r.maturity_date))}` : "sem vencimento",
      ].join(" · "),
    fields: [
      { ...NAME, hint: "Ex.: CDB Banco Exemplo" },
      { name: "type", label: "Tipo", kind: "select", options: FIXED_TYPES, initial: "cdb", half: true },
      { ...INSTITUTION, half: true },
      { name: "invested_amount", label: "Valor investido", kind: "money", required: true, half: true },
      { name: "current_value", label: "Quanto vale hoje", kind: "money", half: true },
      { name: "rate_type", label: "Indexador", kind: "select", options: RATES, initial: "pos_cdi", half: true },
      { name: "rate_value", label: "Taxa", kind: "decimal", required: true, suffix: "%", half: true },
      { name: "investment_date", label: "Aplicado em", kind: "date", required: true, half: true },
      { name: "maturity_date", label: "Vence em", kind: "date", half: true },
      { name: "expected_return", label: "Retorno esperado", kind: "money" },
      { name: "is_redeemed", label: "Já resgatei", kind: "toggle" },
      { name: "redemption_date", label: "Data do resgate", kind: "date", half: true, showIf: (d) => d.is_redeemed === true },
      { name: "redemption_amount", label: "Valor resgatado", kind: "money", half: true, showIf: (d) => d.is_redeemed === true },
      NOTES,
    ],
  },
  {
    key: "variable",
    table: "variable_income",
    title: "Renda variável",
    singular: "Novo ativo",
    closedBy: "is_sold",
    closedLabel: "vendidos",
    value: (r) => num(r.is_sold ? (r.sell_total ?? r.total_invested) : (r.current_value ?? r.total_invested)),
    current: "current_value",
    detail: (r) => `${label(ASSETS, r.asset_type)} · ${plain(r.quantity)} × ${brl(num(r.avg_price))}`,
    derive: (d, changed) => {
      if (changed !== "quantity" && changed !== "avg_price") return d;
      const quantity = parseDecimal(String(d.quantity));
      const price = parseDecimal(String(d.avg_price));
      return quantity === null || price === null
        ? d
        : { ...d, total_invested: Math.round(quantity * price * 100) / 100 };
    },
    fields: [
      { name: "ticker", label: "Código", kind: "text", required: true, hint: "Ex.: ABCD3", half: true },
      { name: "asset_type", label: "Tipo", kind: "select", options: ASSETS, initial: "stock", half: true },
      NAME,
      { name: "quantity", label: "Quantidade", kind: "decimal", required: true, half: true },
      { name: "avg_price", label: "Preço médio (R$)", kind: "decimal", required: true, half: true },
      { name: "total_invested", label: "Total investido", kind: "money", required: true, hint: "Quantidade × preço; ajuste se houve custos" },
      { name: "current_value", label: "Quanto vale hoje", kind: "money", hint: "Em branco, conta o total investido" },
      { name: "investment_date", label: "Comprado em", kind: "date", required: true, half: true },
      { ...INSTITUTION, half: true },
      ...SOLD,
      { name: "sell_total", label: "Total da venda", kind: "money", showIf: sold },
      NOTES,
    ],
  },
  {
    key: "realEstate",
    table: "real_estate",
    title: "Imóveis",
    singular: "Novo imóvel",
    closedBy: "is_sold",
    closedLabel: "vendidos",
    value: (r) => (r.is_sold ? num(r.sell_price ?? r.purchase_price) : estimated(r)),
    current: "current_estimated_value",
    detail: (r) =>
      r.is_rental && r.monthly_rental_income
        ? `aluguel de ${brl(num(r.monthly_rental_income))} por mês`
        : sinceBought(r),
    fields: [
      { ...NAME, hint: "Ex.: Apartamento do centro" },
      { name: "property_type", label: "Tipo", kind: "select", options: PROPERTIES, initial: "apartment" },
      { name: "address", label: "Endereço", kind: "text" },
      { name: "purchase_price", label: "Valor de compra", kind: "money", required: true, half: true },
      { name: "purchase_date", label: "Comprado em", kind: "date", required: true, half: true },
      { name: "current_estimated_value", label: "Quanto vale hoje", kind: "money", hint: "Em branco, conta o valor de compra" },
      { name: "is_financed", label: "É financiado", kind: "toggle" },
      { name: "is_rental", label: "Está alugado", kind: "toggle" },
      { name: "monthly_rental_income", label: "Aluguel por mês", kind: "money", showIf: (d) => d.is_rental === true },
      ...SOLD,
      NOTES,
    ],
  },
  {
    key: "vehicles",
    table: "vehicle",
    title: "Veículos",
    singular: "Novo veículo",
    closedBy: "is_sold",
    closedLabel: "vendidos",
    value: (r) => (r.is_sold ? num(r.sell_price ?? r.purchase_price) : estimated(r)),
    current: "current_estimated_value",
    detail: (r) =>
      [[r.brand, r.model, r.year].filter(Boolean).join(" "), sinceBought(r)].filter(Boolean).join(" · "),
    fields: [
      NAME,
      { name: "vehicle_type", label: "Tipo", kind: "select", options: VEHICLES, initial: "car", half: true },
      { name: "year", label: "Ano", kind: "integer", half: true },
      { name: "brand", label: "Marca", kind: "text", half: true },
      { name: "model", label: "Modelo", kind: "text", half: true },
      { name: "purchase_price", label: "Valor de compra", kind: "money", required: true, half: true },
      { name: "purchase_date", label: "Comprado em", kind: "date", required: true, half: true },
      { name: "current_estimated_value", label: "Quanto vale hoje", kind: "money", hint: "Em branco, conta o valor de compra" },
      { name: "is_financed", label: "É financiado", kind: "toggle" },
      ...SOLD,
      NOTES,
    ],
  },
  {
    key: "liabilities",
    table: "liability",
    title: "Dívidas",
    singular: "Nova dívida",
    closedBy: "is_paid_off",
    closedLabel: "quitadas",
    value: (r) => num(r.is_paid_off ? r.original_amount : r.outstanding_balance),
    current: "outstanding_balance",
    detail: (r) =>
      [
        r.total_installments
          ? `${num(r.paid_installments)} de ${num(r.total_installments)} parcelas`
          : label(DEBTS, r.type),
        r.installment_amount ? `${brl(num(r.installment_amount))} por mês` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    fields: [
      { ...NAME, hint: "Ex.: Financiamento do carro" },
      { name: "type", label: "Tipo", kind: "select", options: DEBTS, initial: "personal_loan" },
      { name: "outstanding_balance", label: "Quanto falta pagar", kind: "money", required: true, half: true },
      { name: "original_amount", label: "Valor original", kind: "money", required: true, half: true },
      { name: "installment_amount", label: "Parcela", kind: "money", half: true },
      { ...INSTITUTION, half: true },
      { name: "paid_installments", label: "Parcelas pagas", kind: "integer", initial: "0", half: true },
      { name: "total_installments", label: "De um total de", kind: "integer", half: true },
      { name: "interest_rate", label: "Juros", kind: "decimal", suffix: "%", half: true },
      {
        name: "interest_rate_period",
        label: "Juros ao",
        kind: "select",
        options: [
          { value: "monthly", label: "mês" },
          { value: "yearly", label: "ano" },
        ],
        initial: "monthly",
        half: true,
      },
      { name: "start_date", label: "Começou em", kind: "date", required: true, half: true },
      { name: "end_date", label: "Termina em", kind: "date", half: true },
      { name: "is_paid_off", label: "Já quitei", kind: "toggle" },
      NOTES,
    ],
  },
];

export function toDraft(fields: HoldingField[], row: RowValues | null): Draft {
  const draft: Draft = {};
  for (const f of fields) {
    const value = row?.[f.name];
    if (f.kind === "toggle") draft[f.name] = value === true;
    else if (f.kind === "money") draft[f.name] = Number(value ?? 0);
    else if (value != null) {
      draft[f.name] = f.kind === "decimal" ? String(value).replace(".", ",") : String(value).slice(0, f.kind === "date" ? 10 : undefined);
    } else draft[f.name] = row ? "" : String(f.initial ?? "");
  }
  return draft;
}

export function visibleFields(fields: HoldingField[], draft: Draft) {
  return fields.filter((f) => !f.showIf || f.showIf(draft));
}

/** Primeiro problema do formulário, em texto pronto para o botão; null se estiver ok. */
export function draftProblem(fields: HoldingField[], draft: Draft): string | null {
  for (const f of visibleFields(fields, draft)) {
    const value = draft[f.name];
    const empty = value === "" || value === 0;
    if (f.required && empty) return `Falta: ${f.label.toLowerCase()}`;
    if (f.kind === "decimal" && !empty && parseDecimal(String(value)) === null) {
      return `Confira: ${f.label.toLowerCase()}`;
    }
  }
  return null;
}

/** Campos escondidos vão como null: desmarcar "já vendi" limpa os dados da venda. */
export function toRow(fields: HoldingField[], draft: Draft): RowValues {
  const visible = new Set(visibleFields(fields, draft).map((f) => f.name));
  const row: RowValues = {};
  for (const f of fields) {
    const value = draft[f.name];
    if (f.kind === "toggle") row[f.name] = value === true;
    else if (!visible.has(f.name) || value === "") row[f.name] = null;
    else if (f.kind === "money") row[f.name] = value === 0 && !f.required ? null : Number(value);
    else if (f.kind === "decimal") row[f.name] = parseDecimal(String(value));
    else if (f.kind === "integer" || f.kind === "institution") row[f.name] = Number(value);
    else row[f.name] = String(value).trim();
  }
  return row;
}

