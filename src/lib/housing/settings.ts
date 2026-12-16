import type { Assumptions, Flows, Position, Scenario } from "./engine"
import { monthsBetween } from "./engine"
import type { HistoryOptions } from "./history"

/** Espelho camelCase de finance.housing_settings. */
export interface HousingSettings {
  brokeragePct: number
  purchaseCostsPct: number
  useFgts: boolean
  interestMonthly: number
  insuranceMonthly: number
  ltvMax: number
  maxInstallmentGrossPct: number
  maxTermMonths: number
  payoffDeadline: string // YYYY-MM-DD
  grossIncomeMonthly: number
  partnerNetIncomeMonthly: number
  partnerContributionMonthly: number
  /** % do meu salário que vai para investimentos — protegido pela regra 1. */
  investContributionPct: number
  /** % do meu salário destinado à casa — pode ir para o custo do imóvel novo. */
  housingContributionPct: number
  /** De onde sai a entrada além de venda + FGTS. */
  downPaymentSource: "house_fund" | "all"
  /** Base do patrimônio na regra 2. */
  netWorthBasis: "net" | "gross"
  condoIptuMode: "fixed" | "pct"
  condoIptuFixedMonthly: number
  condoIptuPctAnnual: number
  reserveMonths: number
  investedTargetPct: number
  investmentReturnAnnual: number
  currentHomeAppreciationAnnual: number
  targetHomeAppreciationAnnual: number
  inflationAnnual: number
  carDepreciationAnnual: number
  fgtsReturnAnnual: number
  fgtsDepositPctGross: number
  currentDebtAmortizationMonthly: number
  contributionWindowMonths: 12 | 24
  considerRaises: boolean
  /** "fixed" usa salaryGrowthAnnual; "cagr" usa o CAGR histórico da categoria 47. */
  salaryGrowthMode: "fixed" | "cagr"
  salaryGrowthAnnual: number
  salaryCagrYears: number
  housingCategoryIds: number[]
  spendingStat: "mean" | "median"
  ignoreOutliers: boolean
  outlierRule: "transaction" | "month"
  outlierTxThreshold: number
  outlierMonthFactor: number
  targetPrice: number | null
}

export const DEFAULT_SETTINGS: HousingSettings = {
  brokeragePct: 0.06,
  purchaseCostsPct: 0.025,
  useFgts: true,
  interestMonthly: 0.0095,
  insuranceMonthly: 0.00035,
  ltvMax: 0.8,
  maxInstallmentGrossPct: 0.3,
  maxTermMonths: 420,
  payoffDeadline: "2041-12-01",
  grossIncomeMonthly: 16000,
  partnerNetIncomeMonthly: 0,
  partnerContributionMonthly: 0,
  investContributionPct: 0.3,
  housingContributionPct: 0.2,
  netWorthBasis: "gross",
  downPaymentSource: "house_fund",
  condoIptuMode: "fixed",
  condoIptuFixedMonthly: 1200,
  condoIptuPctAnnual: 0.01,
  reserveMonths: 12,
  investedTargetPct: 0.5,
  investmentReturnAnnual: 0.105,
  currentHomeAppreciationAnnual: 0.04,
  targetHomeAppreciationAnnual: 0.07,
  inflationAnnual: 0.04,
  carDepreciationAnnual: 0,
  fgtsReturnAnnual: 0.03,
  fgtsDepositPctGross: 0.08,
  currentDebtAmortizationMonthly: 0,
  contributionWindowMonths: 12,
  considerRaises: true,
  salaryGrowthMode: "fixed",
  salaryGrowthAnnual: 0.08,
  salaryCagrYears: 3,
  housingCategoryIds: [1, 4],
  spendingStat: "mean",
  ignoreOutliers: false,
  outlierRule: "transaction",
  outlierTxThreshold: 10000,
  outlierMonthFactor: 2,
  targetPrice: null,
}

/** Colunas snake_case ↔ campos camelCase. */
export const SETTINGS_COLUMNS: Record<keyof HousingSettings, string> = {
  brokeragePct: "brokerage_pct",
  purchaseCostsPct: "purchase_costs_pct",
  useFgts: "use_fgts",
  interestMonthly: "interest_monthly",
  insuranceMonthly: "insurance_monthly",
  ltvMax: "ltv_max",
  maxInstallmentGrossPct: "max_installment_gross_pct",
  maxTermMonths: "max_term_months",
  payoffDeadline: "payoff_deadline",
  grossIncomeMonthly: "gross_income_monthly",
  partnerNetIncomeMonthly: "partner_net_income_monthly",
  partnerContributionMonthly: "partner_contribution_monthly",
  investContributionPct: "invest_contribution_pct",
  housingContributionPct: "housing_contribution_pct",
  netWorthBasis: "net_worth_basis",
  downPaymentSource: "down_payment_source",
  condoIptuMode: "condo_iptu_mode",
  condoIptuFixedMonthly: "condo_iptu_fixed_monthly",
  condoIptuPctAnnual: "condo_iptu_pct_annual",
  reserveMonths: "reserve_months",
  investedTargetPct: "invested_target_pct",
  investmentReturnAnnual: "investment_return_annual",
  currentHomeAppreciationAnnual: "current_home_appreciation_annual",
  targetHomeAppreciationAnnual: "target_home_appreciation_annual",
  inflationAnnual: "inflation_annual",
  carDepreciationAnnual: "car_depreciation_annual",
  fgtsReturnAnnual: "fgts_return_annual",
  fgtsDepositPctGross: "fgts_deposit_pct_gross",
  currentDebtAmortizationMonthly: "current_debt_amortization_monthly",
  contributionWindowMonths: "contribution_window_months",
  considerRaises: "consider_raises",
  salaryGrowthMode: "salary_growth_mode",
  salaryGrowthAnnual: "salary_growth_annual",
  salaryCagrYears: "salary_cagr_years",
  housingCategoryIds: "housing_category_ids",
  spendingStat: "spending_stat",
  ignoreOutliers: "ignore_outliers",
  outlierRule: "outlier_rule",
  outlierTxThreshold: "outlier_tx_threshold",
  outlierMonthFactor: "outlier_month_factor",
  targetPrice: "target_price",
}

/** Converte uma linha do banco (numeric chega como string) para HousingSettings. */
export function settingsFromRow(row: Record<string, unknown> | null | undefined): HousingSettings {
  if (!row) return { ...DEFAULT_SETTINGS }
  const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>
  for (const [key, col] of Object.entries(SETTINGS_COLUMNS)) {
    const v = row[col]
    if (v === undefined) continue
    const def = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[key]
    if (v === null) out[key] = key === "targetPrice" ? null : def
    else if (typeof def === "number" || key === "targetPrice") out[key] = Number(v)
    else if (Array.isArray(def)) out[key] = (v as unknown[]).map(Number)
    else if (key === "payoffDeadline") out[key] = String(v).slice(0, 10)
    else out[key] = v
  }
  return out as unknown as HousingSettings
}

export function settingsToRow(s: HousingSettings): Record<string, unknown> {
  const row: Record<string, unknown> = {}
  for (const [key, col] of Object.entries(SETTINGS_COLUMNS)) {
    row[col] = (s as unknown as Record<string, unknown>)[key]
  }
  return row
}

export function toAssumptions(s: HousingSettings): Assumptions {
  return {
    brokeragePct: s.brokeragePct,
    purchaseCostsPct: s.purchaseCostsPct,
    interestMonthly: s.interestMonthly,
    insuranceMonthly: s.insuranceMonthly,
    ltvMax: s.ltvMax,
    maxInstallmentGrossPct: s.maxInstallmentGrossPct,
    condoIptu:
      s.condoIptuMode === "fixed"
        ? { mode: "fixed", monthly: s.condoIptuFixedMonthly }
        : { mode: "pct", annualPct: s.condoIptuPctAnnual },
    reserveMonths: s.reserveMonths,
    investedTargetPct: s.investedTargetPct,
    useFgts: s.useFgts,
    netWorthBasis: s.netWorthBasis,
    downPaymentSource: s.downPaymentSource,
  }
}

export function toHistoryOptions(s: HousingSettings, today: string): HistoryOptions {
  return {
    today,
    housingCategoryIds: s.housingCategoryIds,
    spendingStat: s.spendingStat,
    ignoreOutliers: s.ignoreOutliers,
    outlierRule: s.outlierRule,
    outlierTxThreshold: s.outlierTxThreshold,
    outlierMonthFactor: s.outlierMonthFactor,
    contributionWindowMonths: s.contributionWindowMonths,
    salaryCagrYears: s.salaryCagrYears,
  }
}

export function toFlows(
  s: HousingSettings,
  salaryMonthly: number,
  nonHousingSpendingMonthly: number,
  grossIncomeMonthly = s.grossIncomeMonthly
): Flows {
  return {
    netIncomeMonthly: salaryMonthly + s.partnerNetIncomeMonthly,
    targetContributionMonthly: s.investContributionPct * salaryMonthly + s.partnerContributionMonthly,
    nonHousingSpendingMonthly,
    grossIncomeMonthly,
  }
}

/** Crescimento salarial anual usado na projeção (0 se "considerar aumentos" estiver desligado). */
export function salaryGrowthRate(s: HousingSettings, historicalCagr: number | null): number {
  if (!s.considerRaises) return 0
  return s.salaryGrowthMode === "fixed" ? s.salaryGrowthAnnual : historicalCagr ?? 0
}

/** Parte do aporte-meta destinada à casa (R$/mês), já incluída no orçamento de moradia. */
export function housingAllocationMonthly(s: HousingSettings, salaryMonthly: number): number {
  return s.housingContributionPct * salaryMonthly
}

/** Prazo da regra 3: meses até a quitação-limite, limitado ao prazo máximo do banco. */
export function termMonthsAt(s: HousingSettings, year: number, month: number): number {
  const dy = Number(s.payoffDeadline.slice(0, 4))
  const dm = Number(s.payoffDeadline.slice(5, 7))
  return Math.max(0, Math.min(s.maxTermMonths, monthsBetween(year, month, dy, dm)))
}

export function buildScenario(
  s: HousingSettings,
  position: Position,
  flows: Flows,
  year: number,
  month: number
): Scenario {
  return { assumptions: toAssumptions(s), position, flows, termMonths: termMonthsAt(s, year, month) }
}
