/**
 * Projeção mês a mês da posição e do imóvel máximo — função pura.
 *
 * Hipóteses (exibidas na página):
 *  - Salário e renda bruta crescem pelo aumento configurado (fixo ou CAGR histórico),
 *    se "considerar aumentos" estiver ligado.
 *  - Gastos sem moradia crescem pela inflação.
 *  - Aporte do mês = aporte histórico + aumento de salário − aumento de gastos + aporte da parceira.
 *  - Investido rende a taxa de investimentos (reserva incluída).
 *  - Do aporte do mês, primeiro sai o "destino casa" (% do salário) para o fundo casa;
 *    o resto vai para a reserva até a meta: N meses × (gastos sem moradia +
 *    orçamento máximo de moradia da regra 1). O que sobra vai para os demais investimentos.
 *    Aporte negativo sai primeiro da parte fora da reserva.
 *  - FGTS rende a sua taxa e recebe % da renda bruta por mês.
 *  - Dívida atual cai pela amortização mensal informada; carro deprecia.
 */
import { evaluate, findMaxPrice, housingBudget, type Evaluation, type Position, type RuleId } from "./engine"
import { addMonths } from "./history"
import { buildScenario, salaryGrowthRate, toFlows, type HousingSettings } from "./settings"

export interface ProjectionInput {
  settings: HousingSettings
  /** Mês de partida (YYYY-MM); t = 0 é a posição do snapshot. */
  startMonth: string
  months: number
  position: Position
  salaryMonthly: number
  salaryCagr: number | null
  nonHousingSpendingMonthly: number
  contributionMonthly: number
  /** Preço do imóvel-alvo hoje (opcional). */
  targetPriceToday: number | null
}

export interface ProjectionPoint {
  t: number
  month: string
  position: Position
  salaryMonthly: number
  grossIncomeMonthly: number
  nonHousingSpendingMonthly: number
  contributionMonthly: number
  termMonths: number
  /** Meta da reserva no mês (N meses de gasto com a casa no teto da regra 1). */
  reserveTarget: number
  maxPrice: number
  maxPriceReal: number
  limiting: RuleId[]
  targetPrice: number | null
  targetEvaluation: Evaluation | null
  maxEvaluation: Evaluation
}

const monthly = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1

export function project(input: ProjectionInput): ProjectionPoint[] {
  const s = input.settings
  const g = salaryGrowthRate(s, input.salaryCagr)
  const rInv = monthly(s.investmentReturnAnnual)
  const rFgts = monthly(s.fgtsReturnAnnual)
  const out: ProjectionPoint[] = []

  let invested = input.position.invested
  let reserve = Math.min(input.position.liquidReserve, invested)
  let fgts = input.position.fgtsBalance
  let houseFund = input.position.houseFund ?? 0

  for (let t = 0; t <= input.months; t++) {
    const years = t / 12
    const salary = input.salaryMonthly * Math.pow(1 + g, years)
    const gross = s.grossIncomeMonthly * Math.pow(1 + g, years)
    const spending = input.nonHousingSpendingMonthly * Math.pow(1 + s.inflationAnnual, years)
    const contribution =
      input.contributionMonthly +
      (salary - input.salaryMonthly) -
      (spending - input.nonHousingSpendingMonthly) +
      s.partnerContributionMonthly

    const flows = toFlows(s, salary, spending, gross)
    const reserveTarget = s.reserveMonths * (spending + Math.max(0, housingBudget(flows)))

    if (t > 0) {
      let other = (invested - reserve) * (1 + rInv)
      reserve *= 1 + rInv
      houseFund *= 1 + rInv
      if (contribution >= 0) {
        const toHouse = Math.min(contribution, s.housingContributionPct * salary)
        houseFund += toHouse
        const rest = contribution - toHouse
        const toReserve = Math.min(rest, Math.max(0, reserveTarget - reserve))
        reserve += toReserve
        other += rest - toReserve
      } else {
        other += contribution
        if (other < 0) {
          reserve += other
          other = 0
        }
      }
      reserve = Math.max(0, reserve)
      invested = reserve + other
      fgts = fgts * (1 + rFgts) + s.fgtsDepositPctGross * gross
    }

    const month = addMonths(input.startMonth, t)
    const position: Position = {
      invested: Math.max(0, invested),
      houseFund,
      liquidReserve: Math.max(0, reserve),
      currentHomeValue:
        input.position.currentHomeValue * Math.pow(1 + s.currentHomeAppreciationAnnual, years),
      currentHomeDebt: Math.max(
        0,
        input.position.currentHomeDebt - s.currentDebtAmortizationMonthly * t
      ),
      carValue: input.position.carValue * Math.pow(1 - s.carDepreciationAnnual, years),
      fgtsBalance: fgts,
    }
    const scenario = buildScenario(
      s,
      position,
      flows,
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7))
    )
    const max = findMaxPrice(scenario)
    const targetPrice =
      input.targetPriceToday != null
        ? input.targetPriceToday * Math.pow(1 + s.targetHomeAppreciationAnnual, years)
        : null

    out.push({
      t,
      month,
      position,
      salaryMonthly: salary,
      grossIncomeMonthly: gross,
      nonHousingSpendingMonthly: spending,
      contributionMonthly: t === 0 ? 0 : contribution,
      termMonths: scenario.termMonths,
      reserveTarget,
      maxPrice: max.maxPrice,
      maxPriceReal: max.maxPrice / Math.pow(1 + s.inflationAnnual, years),
      limiting: max.limiting,
      targetPrice,
      targetEvaluation: targetPrice != null ? evaluate(targetPrice, scenario) : null,
      maxEvaluation: max.evaluation,
    })
  }
  return out
}

/** Primeiro ponto em que o imóvel-alvo (já valorizado) cabe em todas as regras. */
export function earliestAffordable(points: ProjectionPoint[]): ProjectionPoint | null {
  return points.find((p) => p.targetEvaluation?.feasible) ?? null
}
