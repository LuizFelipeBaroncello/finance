/**
 * Contas do próximo carro: juntar e pagar à vista ou financiar. Funções puras.
 * Valores em R$, taxas como fração (0,017 = 1,7%).
 */

export interface CarPlan {
  /** Preço do carro hoje. */
  price: number
  /** Quanto o carro atual entra na troca (0 = sem troca). */
  tradeIn: number
  /** Já guardado para o carro. */
  saved: number
  monthlySaving: number
  monthlyIncome: number
  /** Parte da renda que o carro pode tomar por mês (parcela + custos). */
  maxIncomePct: number
  /** Transferência, documentação e afins, sobre o preço. */
  purchaseCostsPct: number
  interestMonthly: number
  termMonths: number
  insurancePctAnnual: number
  /** IPVA e licenciamento. */
  taxPctAnnual: number
  /** Combustível, manutenção e estacionamento. */
  runningMonthly: number
  depreciationAnnual: number
  priceGrowthAnnual: number
  returnAnnual: number
}

export interface CarMonth {
  t: number
  /** Preço do carro naquele mês, com os custos de compra. */
  cost: number
  /** Guardado mais o valor do carro atual naquele mês. */
  available: number
}

export interface Financing {
  downPayment: number
  financed: number
  installment: number
  interest: number
  /** Parcela + seguro, impostos e uso. */
  monthlyCost: number
  /** Parte da renda; null sem renda informada. */
  incomeShare: number | null
  fits: boolean
}

export const HORIZON_MONTHS = 120
const EPS = 0.005

const monthly = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1

/** Parcela fixa (tabela Price). */
export function installmentOf(financed: number, interestMonthly: number, months: number): number {
  if (financed <= 0) return 0
  if (interestMonthly <= 0) return financed / months
  return (financed * interestMonthly) / (1 - Math.pow(1 + interestMonthly, -months))
}

/** O que custa ter o carro por mês, fora a parcela e a desvalorização. */
export function ownershipMonthly(plan: CarPlan, price = plan.price) {
  const insurance = (price * plan.insurancePctAnnual) / 12
  const tax = (price * plan.taxPctAnnual) / 12
  return {
    insurance,
    tax,
    running: plan.runningMonthly,
    depreciation: (price * plan.depreciationAnnual) / 12,
    cash: insurance + tax + plan.runningMonthly,
  }
}

/** Preço e dinheiro disponível mês a mês, de hoje até `months`. */
export function timeline(plan: CarPlan, months = HORIZON_MONTHS): CarMonth[] {
  const r = monthly(plan.returnAnnual)
  const up = 1 + monthly(plan.priceGrowthAnnual)
  const down = Math.pow(1 - plan.depreciationAnnual, 1 / 12)
  const out: CarMonth[] = []
  let saved = plan.saved
  for (let t = 0; t <= months; t++) {
    if (t > 0) saved = saved * (1 + r) + plan.monthlySaving
    out.push({
      t,
      cost: plan.price * Math.pow(up, t) * (1 + plan.purchaseCostsPct),
      available: saved + plan.tradeIn * Math.pow(down, t),
    })
  }
  return out
}

/** Primeiro mês em que dá para pagar à vista; null se não dá no horizonte. */
export const cashMonth = (months: CarMonth[]) => months.find((m) => m.available >= m.cost - EPS) ?? null

export function finance(plan: CarPlan, at: CarMonth): Financing {
  const financed = Math.max(0, at.cost - at.available)
  const installment = installmentOf(financed, plan.interestMonthly, plan.termMonths)
  const price = at.cost / (1 + plan.purchaseCostsPct)
  const monthlyCost = installment + ownershipMonthly(plan, price).cash
  return {
    downPayment: Math.min(at.available, at.cost),
    financed,
    installment,
    interest: Math.max(0, installment * plan.termMonths - financed),
    monthlyCost,
    incomeShare: plan.monthlyIncome > 0 ? monthlyCost / plan.monthlyIncome : null,
    fits: plan.monthlyIncome > 0 && monthlyCost <= plan.maxIncomePct * plan.monthlyIncome + EPS,
  }
}

/** Primeiro mês em que financiar o que falta já cabe no limite da renda. */
export const financeMonth = (plan: CarPlan, months: CarMonth[]) =>
  months.find((m) => finance(plan, m).fits) ?? null

/** Maior preço que cabe hoje: à vista e financiando dentro do limite da renda. */
export function maxPrices(plan: CarPlan): { cash: number; financed: number } {
  const have = plan.saved + plan.tradeIn
  const cash = have / (1 + plan.purchaseCostsPct)
  const fits = (price: number) => {
    const p = { ...plan, price }
    return finance(p, timeline(p, 0)[0]).fits
  }
  if (!fits(0)) return { cash, financed: 0 }
  let lo = 0
  let hi = 1000
  while (fits(hi)) {
    lo = hi
    hi *= 2
    if (hi > 1e8) return { cash, financed: lo }
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2
    if (fits(mid)) lo = mid
    else hi = mid
  }
  return { cash, financed: Math.floor(lo) }
}
