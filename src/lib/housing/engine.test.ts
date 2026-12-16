import { describe, expect, it } from "vitest"
import {
  chooseWithdrawal,
  evaluate,
  extraCashNeeded,
  findMaxPrice,
  monthsBetween,
  sacFirstInstallment,
  saleProceeds,
  termAlert,
  type Assumptions,
  type Scenario,
} from "./engine"

const A: Assumptions = {
  brokeragePct: 0.06,
  purchaseCostsPct: 0.025,
  interestMonthly: 0.0095,
  insuranceMonthly: 0.00035,
  ltvMax: 0.8,
  maxInstallmentGrossPct: 0.3,
  condoIptu: { mode: "fixed", monthly: 1200 },
  reserveMonths: 12,
  investedTargetPct: 0.5,
  useFgts: true,
  downPaymentSource: "all",
}

/** Cenário folgado: nenhuma regra perto do limite em preços modestos. */
function base(over: Partial<Scenario> = {}): Scenario {
  return {
    assumptions: A,
    position: {
      invested: 1_000_000,
      liquidReserve: 300_000,
      currentHomeValue: 500_000,
      currentHomeDebt: 100_000,
      carValue: 50_000,
      fgtsBalance: 20_000,
    },
    flows: {
      netIncomeMonthly: 40_000,
      targetContributionMonthly: 10_000,
      nonHousingSpendingMonthly: 8_000,
      grossIncomeMonthly: 50_000,
    },
    termMonths: 180,
    ...over,
  }
}

describe("primitivas", () => {
  it("SAC: 1ª parcela = fin/n + fin·(juros + seguro)", () => {
    expect(sacFirstInstallment(180_000, 180, 0.0095, 0.00035)).toBeCloseTo(1000 + 1773, 6)
    expect(sacFirstInstallment(0, 180, 0.01, 0)).toBe(0)
    expect(sacFirstInstallment(1, 0, 0.01, 0)).toBe(Infinity)
  })

  it("venda líquida = valor × (1 − corretagem) − dívida", () => {
    expect(saleProceeds(A, base().position)).toBeCloseTo(500_000 * 0.94 - 100_000)
  })

  it("meses entre datas", () => {
    expect(monthsBetween(2026, 12, 2041, 12)).toBe(180)
    expect(monthsBetween(2026, 12, 2026, 11)).toBe(-1)
  })
})

describe("evaluate: identidades contábeis", () => {
  it("entrada + financiamento = preço + custos", () => {
    const ev = evaluate(900_000, base())
    expect(ev.downPayment + ev.financed).toBeCloseTo(900_000 * 1.025, 4)
    expect(ev.purchaseCosts).toBeCloseTo(22_500)
  })

  it("patrimônio depois = investido + caixa da venda + FGTS + carro − custos (independe de X)", () => {
    const s = base()
    const ev = evaluate(900_000, s)
    const cash = saleProceeds(A, s.position) + 20_000
    expect(ev.netWorthAfter).toBeCloseTo(1_000_000 + cash + 50_000 - 22_500, 4)
    expect(ev.netWorthAfter).toBeCloseTo(ev.investedAfter + 900_000 - ev.financed + 50_000, 4)
  })

  it("sem FGTS, ele não entra na entrada", () => {
    const s = base({ assumptions: { ...A, useFgts: false } })
    expect(evaluate(900_000, s).fgtsUsed).toBe(0)
  })

  it("condomínio+IPTU como % do preço", () => {
    const s = base({ assumptions: { ...A, condoIptu: { mode: "pct", annualPct: 0.012 } } })
    expect(evaluate(1_000_000, s).condoIptuMonthly).toBeCloseTo(1000)
  })
})

describe("regra 1 — aporte não cai", () => {
  it("falha quando o custo da casa passa do orçamento de moradia", () => {
    // orçamento = 12.000 − 6.000 − 5.000 = 1.000 < condomínio 1.200
    const s = base({
      flows: {
        netIncomeMonthly: 12_000,
        targetContributionMonthly: 6_000,
        nonHousingSpendingMonthly: 5_000,
        grossIncomeMonthly: 50_000,
      },
    })
    const ev = evaluate(300_000, s)
    expect(ev.housingBudgetMonthly).toBe(1_000)
    const r1 = ev.rules.find((r) => r.id === "r1_budget")!
    expect(r1.ok).toBe(false)
    expect(r1.slack).toBeCloseTo(1_000 - ev.housingCostMonthly)
  })

  it("é o que trava quando a renda é a restrição", () => {
    const s = base({
      flows: { ...base().flows, netIncomeMonthly: 23_000 }, // orçamento 5.000
    })
    const res = findMaxPrice(s)
    expect(res.limiting).toContain("r1_budget")
    expect(res.evaluation.housingCostMonthly).toBeLessThanOrEqual(5_000 + 0.01)
  })
})

describe("regra 2 — investido ≥ meta do patrimônio", () => {
  it("o X escolhido nunca deixa o investido abaixo da meta", () => {
    const ev = evaluate(1_500_000, base())
    expect(ev.investedAfter).toBeGreaterThanOrEqual(0.5 * ev.netWorthAfter - 0.01)
  })

  it("quando já estou abaixo da meta, X fica negativo (caixa da venda volta aos investimentos)", () => {
    const s = base({
      position: {
        invested: 100_000,
        liquidReserve: 30_000,
        currentHomeValue: 500_000,
        currentHomeDebt: 0,
        carValue: 50_000,
        fgtsBalance: 0,
      },
      flows: { ...base().flows, nonHousingSpendingMonthly: 1_000 },
    })
    const { x, r2ok } = chooseWithdrawal(400_000, s)
    expect(r2ok).toBe(true)
    expect(x).toBeLessThan(0)
    const ev = evaluate(400_000, s)
    expect(ev.investedAfter / ev.netWorthAfter).toBeCloseTo(0.5, 3)
  })

  it("trava quando o patrimônio ilíquido é grande demais", () => {
    const s = base({
      position: {
        invested: 10_000,
        liquidReserve: 10_000,
        currentHomeValue: 0,
        currentHomeDebt: 0,
        carValue: 200_000,
        fgtsBalance: 0,
      },
    })
    const ev = evaluate(100_000, s)
    expect(ev.failing).toContain("r2_invested")
  })
})

describe("regra 2 — base bruta (como na planilha)", () => {
  const gross = (over: Partial<Scenario> = {}) =>
    base({ assumptions: { ...A, netWorthBasis: "gross" }, ...over })

  it("patrimônio bruto = investido (+FGTS) + imóvel + carro, sem descontar dívida", () => {
    const ev = evaluate(900_000, gross())
    expect(ev.netWorthAfter).toBeCloseTo(ev.investedAfter + 900_000 + 50_000, 4)
    expect(ev.netWorthBefore).toBeCloseTo(1_020_000 + 500_000 + 50_000)
  })

  it("o X escolhido respeita a meta na base bruta", () => {
    const ev = evaluate(900_000, gross())
    expect(ev.investedAfter).toBeGreaterThanOrEqual(0.5 * ev.netWorthAfter - 0.01)
  })

  it("é mais restritiva que a base líquida quando há financiamento", () => {
    expect(findMaxPrice(gross()).maxPrice).toBeLessThanOrEqual(findMaxPrice(base()).maxPrice)
  })

  it("reproduz os % da planilha antes da compra", () => {
    const s = gross({
      position: {
        invested: 235_554.61 - 18_562.45, // planilha: total inclui o FGTS
        liquidReserve: 42_100,
        currentHomeValue: 247_041.9,
        currentHomeDebt: 150_000,
        carValue: 100_000,
        fgtsBalance: 18_562.45,
      },
    })
    expect(evaluate(300_000, s).investedPctBefore).toBeCloseTo(0.4043, 4)
  })
})

describe("entrada só do fundo casa", () => {
  const AH: Assumptions = { ...A, downPaymentSource: "house_fund" }
  const fund = (houseFund: number) =>
    base({ assumptions: AH, position: { ...base().position, houseFund } })

  it("sem fundo casa, X ≤ 0: investimentos não entram na entrada", () => {
    const ev = evaluate(1_500_000, fund(0))
    expect(ev.withdrawal).toBeLessThanOrEqual(0)
    expect(ev.downPayment).toBeLessThanOrEqual(saleProceeds(A, base().position) + 20_000 + 0.01)
  })

  it("retirada limitada ao saldo do fundo casa", () => {
    const ev = evaluate(700_000, fund(50_000))
    expect(ev.withdrawal).toBeLessThanOrEqual(50_000 + 0.01)
    expect(ev.withdrawal).toBeGreaterThan(0)
  })

  it("retirada do fundo não reduz a reserva", () => {
    const ev = evaluate(700_000, fund(50_000))
    expect(ev.reserveAfter).toBe(300_000)
  })

  it("fundo casa conta como investido na regra 2", () => {
    expect(evaluate(500_000, fund(50_000)).investedBefore).toBe(1_000_000 + 50_000 + 20_000)
  })

  it("mais fundo casa nunca reduz o imóvel máximo; modo 'all' ≥ modo fundo", () => {
    const a = findMaxPrice(fund(0)).maxPrice
    const b = findMaxPrice(fund(100_000)).maxPrice
    expect(b).toBeGreaterThanOrEqual(a)
    expect(findMaxPrice(base()).maxPrice).toBeGreaterThanOrEqual(a)
  })

  it("quanto falta = valor a juntar no fundo casa", () => {
    const s = fund(0)
    const target = findMaxPrice(s).maxPrice * 1.2
    const extra = extraCashNeeded(target, s)!
    expect(extra).toBeGreaterThan(0)
    expect(evaluate(target, fund(extra)).feasible).toBe(true)
  })
})

describe("FGTS na regra 2", () => {
  it("conta como investido antes da compra", () => {
    expect(evaluate(500_000, base()).investedBefore).toBe(1_020_000)
  })
  it("usado na entrada: sai do investido; não usado: continua", () => {
    const used = evaluate(500_000, base())
    const kept = evaluate(500_000, base({ assumptions: { ...A, useFgts: false } }))
    expect(used.investedAfter).toBeCloseTo(1_000_000 - used.withdrawal)
    expect(kept.investedAfter).toBeCloseTo(1_000_000 - kept.withdrawal + 20_000)
    // patrimônio líquido depois é o mesmo nos dois casos (FGTS só muda de lugar)
    expect(kept.netWorthAfter).toBeCloseTo(used.netWorthAfter, 4)
  })
})

describe("regra 3 — quitação até o prazo", () => {
  it("prazo zero com financiamento falha", () => {
    const ev = evaluate(2_000_000, base({ termMonths: 0 }))
    expect(ev.financed).toBeGreaterThan(0)
    expect(ev.failing).toContain("r3_term")
  })

  it("prazo menor reduz o imóvel máximo e gera alerta", () => {
    const s = base({ termMonths: 60 })
    const short = findMaxPrice(s)
    const long = findMaxPrice({ ...s, termMonths: 420 })
    expect(long.maxPrice).toBeGreaterThan(short.maxPrice)
    const alert = termAlert(s, 420, short)
    expect(alert?.maxPriceWithBankTerm).toBe(long.maxPrice)
  })

  it("sem alerta quando o prazo já é o máximo do banco", () => {
    expect(termAlert(base({ termMonths: 420 }), 420)).toBeNull()
  })
})

describe("regra 4 — reserva ≥ N meses de gasto com a casa nova", () => {
  it("reserva depois cobre os meses exigidos no máximo", () => {
    const res = findMaxPrice(base())
    const ev = res.evaluation
    expect(ev.reserveAfter).toBeGreaterThanOrEqual(ev.reserveRequired - 0.01)
  })

  it("X é limitado para não comer a reserva", () => {
    const s = base({
      position: { ...base().position, invested: 400_000, liquidReserve: 150_000 },
    })
    const ev = evaluate(700_000, s)
    expect(ev.rules.find((r) => r.id === "r4_reserve")!.ok).toBe(true)
    expect(ev.reserveAfter).toBeGreaterThanOrEqual(ev.reserveRequired - 0.01)
  })

  it("trava quando a reserva é pequena e os gastos altos", () => {
    const s = base({
      // sem venda nem FGTS: não há caixa para reforçar a reserva
      position: {
        invested: 100_000,
        liquidReserve: 100_000,
        currentHomeValue: 0,
        currentHomeDebt: 0,
        carValue: 0,
        fgtsBalance: 0,
      },
      flows: { ...base().flows, nonHousingSpendingMonthly: 6_000 },
    })
    const res = findMaxPrice(s)
    expect(res.none).toBe(false)
    expect(res.limiting).toContain("r4_reserve")
  })
})

describe("restrições do banco", () => {
  it("LTV: financiamento ≤ 80% do preço", () => {
    const res = findMaxPrice(base())
    expect(res.evaluation.financed).toBeLessThanOrEqual(0.8 * res.maxPrice + 0.01)
  })

  it("DTI: parcela ≤ 30% da renda bruta trava com renda bruta baixa", () => {
    const s = base({ flows: { ...base().flows, grossIncomeMonthly: 8_000 } })
    const res = findMaxPrice(s)
    expect(res.limiting).toContain("bank_dti")
    expect(res.evaluation.firstInstallment).toBeLessThanOrEqual(2_400 + 0.01)
  })
})

describe("busca binária do preço máximo", () => {
  it("o máximo é viável e +0,2% já não é", () => {
    const s = base()
    const res = findMaxPrice(s)
    expect(res.none).toBe(false)
    expect(evaluate(res.maxPrice, s).feasible).toBe(true)
    expect(evaluate(res.maxPrice * 1.002 + 1000, s).feasible).toBe(false)
    expect(res.limiting.length).toBeGreaterThan(0)
  })

  it("viabilidade é monótona numa grade de preços", () => {
    const s = base()
    const res = findMaxPrice(s)
    for (let p = 0; p <= res.maxPrice; p += res.maxPrice / 40) {
      expect(evaluate(p, s).feasible).toBe(true)
    }
  })

  it("nenhum preço cabe quando o orçamento é negativo", () => {
    const s = base({ flows: { ...base().flows, netIncomeMonthly: 10_000 } })
    const res = findMaxPrice(s)
    expect(res.none).toBe(true)
    expect(res.limiting).toContain("r1_budget")
  })

  it("mais renda nunca reduz o imóvel máximo", () => {
    const a = findMaxPrice(base()).maxPrice
    const b = findMaxPrice(base({ flows: { ...base().flows, netIncomeMonthly: 60_000 } })).maxPrice
    expect(b).toBeGreaterThanOrEqual(a)
  })
})

describe("quanto falta para o alvo", () => {
  it("0 quando já cabe", () => {
    const s = base()
    expect(extraCashNeeded(findMaxPrice(s).maxPrice * 0.9, s)).toBe(0)
  })

  it("o valor extra devolvido torna o alvo viável", () => {
    const s = base({
      position: { ...base().position, invested: 200_000, liquidReserve: 150_000 },
    })
    const target = findMaxPrice(s).maxPrice * 1.3
    const extra = extraCashNeeded(target, s)!
    expect(extra).toBeGreaterThan(0)
    const withExtra: Scenario = {
      ...s,
      position: {
        ...s.position,
        invested: s.position.invested + extra,
        liquidReserve: s.position.liquidReserve + extra,
      },
    }
    expect(evaluate(target, withExtra).feasible).toBe(true)
  })
})
