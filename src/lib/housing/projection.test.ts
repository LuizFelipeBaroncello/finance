import { describe, expect, it } from "vitest"
import { earliestAffordable, project } from "./projection"
import {
  DEFAULT_SETTINGS,
  housingAllocationMonthly,
  settingsFromRow,
  settingsToRow,
  termMonthsAt,
  salaryGrowthRate,
  toAssumptions,
  toFlows,
} from "./settings"

const input = {
  // modo CAGR: o crescimento vem de `salaryCagr` (os testes zeram para isolar efeitos)
  settings: { ...DEFAULT_SETTINGS, grossIncomeMonthly: 30_000, salaryGrowthMode: "cagr" as const },
  startMonth: "2026-12",
  months: 36,
  position: {
    invested: 300_000,
    liquidReserve: 150_000,
    currentHomeValue: 400_000,
    currentHomeDebt: 100_000,
    carValue: 50_000,
    fgtsBalance: 20_000,
  },
  salaryMonthly: 20_000,
  salaryCagr: 0.05,
  nonHousingSpendingMonthly: 5_000,
  contributionMonthly: 8_000,
  targetPriceToday: null as number | null,
}

describe("settings", () => {
  it("prazo da regra 3 = meses até dez/2041, limitado ao banco", () => {
    expect(termMonthsAt(DEFAULT_SETTINGS, 2026, 12)).toBe(180)
    expect(termMonthsAt({ ...DEFAULT_SETTINGS, maxTermMonths: 120 }, 2026, 12)).toBe(120)
    expect(termMonthsAt(DEFAULT_SETTINGS, 2042, 1)).toBe(0)
  })

  it("aporte-meta padrão 50% = 30% investimentos (protegido) + 20% casa (no orçamento)", () => {
    expect(DEFAULT_SETTINGS.investContributionPct + DEFAULT_SETTINGS.housingContributionPct).toBeCloseTo(0.5)
    const f = toFlows({ ...DEFAULT_SETTINGS, partnerContributionMonthly: 1_000 }, 10_000, 4_000)
    expect(f.targetContributionMonthly).toBe(3_000 + 1_000)
    // orçamento de moradia = 10.000 − 4.000 − 4.000 = 2.000, dos quais 2.000 são os 20% da casa
    expect(f.netIncomeMonthly - f.targetContributionMonthly - f.nonHousingSpendingMonthly).toBe(2_000)
    expect(housingAllocationMonthly(DEFAULT_SETTINGS, 10_000)).toBe(2_000)
  })

  it("mais % para investimento reduz o orçamento de moradia", () => {
    const a = toFlows(DEFAULT_SETTINGS, 10_000, 4_000)
    const b = toFlows({ ...DEFAULT_SETTINGS, investContributionPct: 0.5, housingContributionPct: 0 }, 10_000, 4_000)
    expect(b.targetContributionMonthly - a.targetContributionMonthly).toBe(2_000)
  })

  it("base do patrimônio passa para o motor", () => {
    expect(toAssumptions(DEFAULT_SETTINGS).netWorthBasis).toBe("gross") // padrão = planilha
    expect(toAssumptions({ ...DEFAULT_SETTINGS, netWorthBasis: "net" }).netWorthBasis).toBe("net")
  })

  it("round-trip linha do banco (numeric como string)", () => {
    const row = settingsToRow(DEFAULT_SETTINGS)
    const asStrings = Object.fromEntries(
      Object.entries(row).map(([k, v]) => [k, typeof v === "number" ? String(v) : v])
    )
    expect(settingsFromRow(asStrings)).toEqual(DEFAULT_SETTINGS)
    expect(settingsFromRow(null)).toEqual(DEFAULT_SETTINGS)
  })
})

describe("project", () => {
  it("t = 0 reproduz a posição de hoje", () => {
    const pts = project(input)
    expect(pts).toHaveLength(37)
    expect(pts[0].position.invested).toBe(300_000)
    expect(pts[0].month).toBe("2026-12")
    expect(pts[36].month).toBe("2029-12")
  })

  it("investido cresce com rendimento + aporte", () => {
    const pts = project({ ...input, salaryCagr: 0, months: 1 })
    const r = Math.pow(1.105, 1 / 12) - 1
    const aporte = 8_000 - 5_000 * (Math.pow(1.04, 1 / 12) - 1)
    // 20% do salário (4.000) vai para o fundo casa; o resto para os investimentos
    expect(pts[1].position.houseFund).toBeCloseTo(4_000, 4)
    expect(pts[1].position.invested).toBeCloseTo(300_000 * (1 + r) + aporte - 4_000, 4)
  })

  it("aportes enchem a reserva primeiro, até a meta", () => {
    const low = { ...input, months: 120, salaryCagr: 0, position: { ...input.position, liquidReserve: 10_000 } }
    const pts = project(low)
    const target = pts[1].reserveTarget
    expect(target).toBeGreaterThan(10_000)
    // mês 1: todo o aporte (8.000) vai para a reserva
    const r = Math.pow(1.105, 1 / 12) - 1
    expect(pts[1].position.liquidReserve).toBeCloseTo(
      Math.min(target, 10_000 * (1 + r) + pts[1].contributionMonthly - 0.2 * 20_000),
      4
    )
    // depois de atingir, a reserva fica na meta (só rende) e o resto vai para fora dela
    const hit = pts.findIndex((p) => p.position.liquidReserve >= p.reserveTarget - 0.01)
    expect(hit).toBeGreaterThan(0)
    expect(hit).toBeLessThan(pts.length - 1)
    const p = pts[hit + 1]
    expect(p.position.liquidReserve).toBeLessThanOrEqual(Math.max(p.reserveTarget, pts[hit].position.liquidReserve * (1 + r)) + 0.01)
    expect(p.position.invested).toBeGreaterThan(pts[hit].position.invested)
  })

  it("fundo casa acumula o destino casa com rendimento", () => {
    const pts = project({ ...input, salaryCagr: 0, months: 2 })
    const r = Math.pow(1.105, 1 / 12) - 1
    expect(pts[0].position.houseFund).toBe(0)
    expect(pts[2].position.houseFund).toBeCloseTo(4_000 * (1 + r) + 4_000, 4)
  })

  it("destino casa limitado ao aporte do mês", () => {
    const pts = project({ ...input, salaryCagr: 0, months: 1, contributionMonthly: 1_000 })
    expect(pts[1].position.houseFund).toBeCloseTo(pts[1].contributionMonthly, 4)
  })

  it("aporte negativo sai primeiro de fora da reserva", () => {
    const pts = project({ ...input, salaryCagr: 0, months: 1, contributionMonthly: -20_000 })
    const r = Math.pow(1.105, 1 / 12) - 1
    expect(pts[1].position.liquidReserve).toBeCloseTo(150_000 * (1 + r), 4)
  })

  it("meta da reserva = N meses × (gastos + orçamento de moradia da regra 1)", () => {
    const p0 = project({ ...input, months: 0 })[0]
    const budget = 20_000 - 0.3 * 20_000 - 5_000
    expect(p0.reserveTarget).toBeCloseTo(12 * (5_000 + budget))
  })

  it("toggle de aumentos: desligado mantém o salário fixo", () => {
    const off = project({ ...input, settings: { ...input.settings, considerRaises: false } })
    expect(off[36].salaryMonthly).toBe(20_000)
    const on = project(input)
    expect(on[36].salaryMonthly).toBeCloseTo(20_000 * 1.05 ** 3)
  })

  it("aumento salarial padrão: fixo 8% a.a., ignorando o CAGR histórico", () => {
    expect(DEFAULT_SETTINGS.salaryGrowthMode).toBe("fixed")
    expect(DEFAULT_SETTINGS.salaryGrowthAnnual).toBe(0.08)
    const pts = project({ ...input, settings: { ...DEFAULT_SETTINGS, grossIncomeMonthly: 30_000 }, salaryCagr: 0.3 })
    expect(pts[36].salaryMonthly).toBeCloseTo(20_000 * 1.08 ** 3)
    expect(pts[36].grossIncomeMonthly).toBeCloseTo(30_000 * 1.08 ** 3)
  })

  it("salaryGrowthRate respeita modo e toggle", () => {
    expect(salaryGrowthRate(DEFAULT_SETTINGS, 0.3)).toBe(0.08)
    expect(salaryGrowthRate({ ...DEFAULT_SETTINGS, salaryGrowthAnnual: 0.05 }, 0.3)).toBe(0.05)
    expect(salaryGrowthRate({ ...DEFAULT_SETTINGS, salaryGrowthMode: "cagr" }, 0.3)).toBe(0.3)
    expect(salaryGrowthRate({ ...DEFAULT_SETTINGS, salaryGrowthMode: "cagr" }, null)).toBe(0)
    expect(salaryGrowthRate({ ...DEFAULT_SETTINGS, considerRaises: false }, 0.3)).toBe(0)
  })

  it("prazo encolhe com o tempo (regra 3)", () => {
    const pts = project(input)
    expect(pts[0].termMonths).toBe(180)
    expect(pts[12].termMonths).toBe(168)
  })

  it("valor real = nominal ÷ inflação acumulada", () => {
    const pts = project(input)
    expect(pts[24].maxPriceReal).toBeCloseTo(pts[24].maxPrice / 1.04 ** 2)
  })

  it("encontra o primeiro mês em que o alvo cabe", () => {
    const today = project(input)[0].maxPrice
    const pts = project({ ...input, targetPriceToday: today * 1.15 })
    const hit = earliestAffordable(pts)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeGreaterThan(0)
    expect(hit!.maxPrice).toBeGreaterThanOrEqual(hit!.targetPrice! - 1)
    expect(pts[hit!.t - 1].targetEvaluation!.feasible).toBe(false)
  })

  it("alvo inalcançável devolve null", () => {
    const pts = project({ ...input, months: 6, targetPriceToday: 50_000_000 })
    expect(earliestAffordable(pts)).toBeNull()
  })
})
