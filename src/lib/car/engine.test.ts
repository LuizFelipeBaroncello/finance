import { describe, expect, it } from "vitest"
import { cashMonth, finance, financeMonth, installmentOf, maxPrices, ownershipMonthly, timeline, type CarPlan } from "./engine"

const PLAN: CarPlan = {
  price: 100_000, tradeIn: 0, saved: 0, monthlySaving: 0, monthlyIncome: 0, maxIncomePct: 0.15, purchaseCostsPct: 0,
  interestMonthly: 0, termMonths: 10, insurancePctAnnual: 0, taxPctAnnual: 0, runningMonthly: 0,
  depreciationAnnual: 0, priceGrowthAnnual: 0, returnAnnual: 0,
}

describe("próximo carro", () => {
  it("parcela Price confere com o valor presente das parcelas", () => {
    const p = installmentOf(50_000, 0.017, 48)
    let present = 0
    for (let n = 1; n <= 48; n++) present += p / Math.pow(1.017, n)
    expect(present).toBeCloseTo(50_000, 4)
    expect(installmentOf(50_000, 0, 10)).toBe(5000)
    expect(installmentOf(0, 0.017, 48)).toBe(0)
  })

  it("à vista quando o guardado mais a troca alcançam o preço com custos", () => {
    const plan = { ...PLAN, purchaseCostsPct: 0.02, tradeIn: 40_000, saved: 2000, monthlySaving: 5000 }
    expect(cashMonth(timeline(plan))!.t).toBe(12)
    expect(cashMonth(timeline({ ...plan, monthlySaving: 0 }))).toBeNull()
  })

  it("carro que sobe de preço e troca que desvaloriza adiam a compra", () => {
    const base = { ...PLAN, tradeIn: 40_000, monthlySaving: 2000 }
    const moving = { ...base, priceGrowthAnnual: 0.05, depreciationAnnual: 0.1 }
    expect(cashMonth(timeline(base))!.t).toBe(30)
    expect(cashMonth(timeline(moving))!.t).toBeGreaterThan(30)
    expect(cashMonth(timeline({ ...moving, returnAnnual: 0.1 }))!.t).toBeLessThan(cashMonth(timeline(moving))!.t)
    const year = timeline(moving)[12]
    expect(year.cost).toBeCloseTo(105_000)
    expect(year.available).toBeCloseTo(24_000 + 36_000)
  })

  it("custo mensal soma parcela, seguro, impostos e uso, e compara com a renda", () => {
    const plan = { ...PLAN, saved: 40_000, insurancePctAnnual: 0.06, taxPctAnnual: 0.042, runningMonthly: 650, monthlyIncome: 30_000, maxIncomePct: 0.25 }
    const f = finance(plan, timeline(plan, 0)[0])
    expect(f).toMatchObject({ financed: 60_000, installment: 6000, interest: 0, downPayment: 40_000 })
    expect(f.monthlyCost).toBeCloseTo(6000 + 500 + 350 + 650)
    expect(f.incomeShare).toBeCloseTo(0.25)
    expect(f.fits).toBe(true)
    expect(finance({ ...plan, maxIncomePct: 0.24 }, timeline(plan, 0)[0]).fits).toBe(false)
    expect(ownershipMonthly({ ...plan, depreciationAnnual: 0.12 }).depreciation).toBeCloseTo(1000)
  })

  it("quem tem mais que o preço não financia nem paga juros", () => {
    const plan = { ...PLAN, saved: 150_000, interestMonthly: 0.02 }
    expect(finance(plan, timeline(plan, 0)[0])).toMatchObject({ financed: 0, installment: 0, interest: 0, downPayment: 100_000 })
  })

  it("acha quando financiar passa a caber e o preço máximo de hoje", () => {
    const plan = { ...PLAN, monthlySaving: 10_000, monthlyIncome: 40_000 }
    expect(financeMonth(plan, timeline(plan))!.t).toBe(4)
    expect(financeMonth({ ...plan, monthlyIncome: 0 }, timeline(plan))).toBeNull()
    const max = maxPrices({ ...plan, saved: 30_000, purchaseCostsPct: 0.5 })
    expect(max.cash).toBeCloseTo(20_000)
    expect(max.financed).toBeCloseTo(60_000, -1)
    expect(maxPrices({ ...plan, runningMonthly: 9000 }).financed).toBe(0)
  })
})
