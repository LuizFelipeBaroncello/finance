import { describe, expect, it } from "vitest"
import { addMonths, median, salaryCagr, summarizeHistory, type HistoryOptions, type HistoryTx } from "./history"

const OPTS: HistoryOptions = {
  today: "2026-12-16",
  housingCategoryIds: [1, 4],
  spendingStat: "mean",
  ignoreOutliers: false,
  outlierRule: "transaction",
  outlierTxThreshold: 10_000,
  outlierMonthFactor: 2,
  contributionWindowMonths: 12,
  salaryCagrYears: 1,
}

let id = 0
const tx = (date: string, amount: number, type: string, category_id: number | null): HistoryTx => ({
  trans_id: ++id,
  date,
  amount,
  type,
  category_id,
})

/** 24 meses (dez/24–nov/26): salário 10k→12k, gasto 3k + casa 2k, transferências. */
function fixture(): HistoryTx[] {
  const out: HistoryTx[] = []
  for (let i = 0; i < 24; i++) {
    const m = addMonths("2024-12", i)
    out.push(tx(`${m}-05`, i < 12 ? 10_000 : 12_000, "credit", 47))
    // convenção antiga: débito negativo; nova: positivo — ABS resolve
    out.push(tx(`${m}-10`, i % 2 ? -3_000 : 3_000, "debit", 5))
    out.push(tx(`${m}-11`, 2_000, "debit", 1))
    out.push(tx(`${m}-12`, 9_999, "debit", 21)) // transferência interna enviada
    out.push(tx(`${m}-13`, 9_999, "credit", 49)) // transferência interna recebida
  }
  out.push(tx("2026-12-01", 99_999, "debit", 5)) // mês corrente: fora da janela
  out.push(tx("2027-03-01", 99_999, "debit", 5)) // futura
  return out
}

describe("summarizeHistory", () => {
  it("janela = 12 meses completos antes do mês atual", () => {
    const h = summarizeHistory(fixture(), OPTS)
    expect(h.windowStart).toBe("2025-12")
    expect(h.windowEnd).toBe("2026-11")
    expect(h.months).toHaveLength(24)
  })

  it("salário médio, gastos sem moradia e moradia usam ABS e ignoram 21/49", () => {
    const h = summarizeHistory(fixture(), OPTS)
    expect(h.salaryMonthlyAvg12).toBe(12_000)
    expect(h.nonHousingSpendingMonthly).toBe(3_000)
    expect(h.housingSpendingMonthly).toBe(2_000)
    expect(h.contributionMonthlyAvg).toBe(12_000 - 5_000)
  })

  it("aporte com janela de 24 meses", () => {
    const h = summarizeHistory(fixture(), { ...OPTS, contributionWindowMonths: 24 })
    expect(h.contributionMonthlyAvg).toBe(11_000 - 5_000)
  })

  it("CAGR do salário (categoria 47)", () => {
    const h = summarizeHistory(fixture(), OPTS)
    expect(h.salaryCagr).toBeCloseTo(0.2)
  })

  it("outlier por transação: considera por padrão, exclui com o botão", () => {
    const txs = [...fixture(), tx("2026-09-15", 60_000, "debit", 3)]
    expect(summarizeHistory(txs, OPTS).nonHousingSpendingMonthly).toBe(3_000 + 5_000)
    const h = summarizeHistory(txs, { ...OPTS, ignoreOutliers: true })
    expect(h.nonHousingSpendingMonthly).toBe(3_000)
    expect(h.outliers).toHaveLength(1)
    expect(h.outliers[0].amount).toBe(60_000)
  })

  it("outlier por mês: exclui meses acima de k × mediana", () => {
    const txs = [...fixture(), tx("2026-09-15", 6_000, "debit", 3)] // set/26 = 9k > 2×3k
    const h = summarizeHistory(txs, { ...OPTS, ignoreOutliers: true, outlierRule: "month" })
    expect(h.outliers.map((o) => o.month)).toEqual(["2026-09"])
    expect(h.nonHousingSpendingMonthly).toBe(3_000)
  })

  it("mediana resiste a outlier sem excluí-lo", () => {
    const txs = [...fixture(), tx("2026-09-15", 60_000, "debit", 3)]
    expect(summarizeHistory(txs, { ...OPTS, spendingStat: "median" }).nonHousingSpendingMonthly).toBe(3_000)
  })
})

describe("helpers", () => {
  it("addMonths cruza anos", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01")
    expect(addMonths("2026-01", -1)).toBe("2025-12")
    expect(addMonths("2026-05", -24)).toBe("2024-05")
  })
  it("median", () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(median([])).toBe(0)
  })
  it("salaryCagr devolve null sem histórico", () => {
    expect(salaryCagr([], "2026-11", 3)).toBeNull()
  })
})
