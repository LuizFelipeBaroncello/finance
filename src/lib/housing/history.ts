/**
 * Agregações históricas a partir das transações — funções puras.
 *
 * Convenções do banco:
 *  - Sempre ABS(amount); o sentido vem de `type` ('debit' | 'credit').
 *  - Salário = categoria 47. Transferências internas: 21 (enviada) e 49 (recebida).
 */

export const SALARY_CATEGORY_ID = 47
export const TRANSFER_OUT_CATEGORY_ID = 21
export const TRANSFER_IN_CATEGORY_ID = 49

export interface HistoryTx {
  trans_id: number
  /** YYYY-MM-DD */
  date: string
  amount: number
  type: string
  category_id: number | null
  description?: string
}

export interface HistoryOptions {
  /** Hoje (YYYY-MM-DD). A janela usa os meses completos anteriores ao mês atual. */
  today: string
  housingCategoryIds: number[]
  spendingStat: "mean" | "median"
  ignoreOutliers: boolean
  outlierRule: "transaction" | "month"
  outlierTxThreshold: number
  outlierMonthFactor: number
  contributionWindowMonths: 12 | 24
  salaryCagrYears: number
}

export interface MonthPoint {
  month: string // YYYY-MM
  salary: number
  income: number
  spending: number
  nonHousingSpending: number
  housingSpending: number
  contribution: number
  outlier: boolean
}

export interface OutlierItem {
  kind: "transaction" | "month"
  month: string
  amount: number
  trans_id?: number
  description?: string
}

export interface HistorySummary {
  windowStart: string
  windowEnd: string
  months: MonthPoint[] // últimos 24 meses completos, do mais antigo ao mais recente
  salaryMonthlyAvg12: number
  salaryCagr: number | null
  salaryCagrBasis: { fromSum: number; toSum: number; years: number } | null
  nonHousingSpendingMonthly: number
  housingSpendingMonthly: number
  contributionMonthlyAvg: number
  outliers: OutlierItem[]
  provenance: Record<string, string>
}

export function monthKey(date: string): string {
  return date.slice(0, 7)
}

export function addMonths(ym: string, delta: number): string {
  const y = Number(ym.slice(0, 4))
  const m = Number(ym.slice(5, 7)) - 1 + delta
  const yy = y + Math.floor(m / 12)
  const mm = ((m % 12) + 12) % 12
  return `${yy}-${String(mm + 1).padStart(2, "0")}`
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0
}

export function median(xs: number[]): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Lista de meses [from, to] inclusive. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m)
  return out
}

function isSpending(t: HistoryTx) {
  return t.type === "debit" && t.category_id !== TRANSFER_OUT_CATEGORY_ID
}
function isIncome(t: HistoryTx) {
  return (
    t.type === "credit" &&
    t.category_id !== TRANSFER_IN_CATEGORY_ID &&
    t.category_id !== TRANSFER_OUT_CATEGORY_ID
  )
}

/**
 * CAGR do salário: soma dos 12 meses até `endMonth` vs a soma dos 12 meses
 * terminados `years` anos antes.
 */
export function salaryCagr(
  txs: HistoryTx[],
  endMonth: string,
  years: number
): { cagr: number; fromSum: number; toSum: number; years: number } | null {
  const sumWindow = (end: string) => {
    const start = addMonths(end, -11)
    return txs
      .filter((t) => t.category_id === SALARY_CATEGORY_ID)
      .filter((t) => {
        const m = monthKey(t.date)
        return m >= start && m <= end
      })
      .reduce((s, t) => s + Math.abs(t.amount), 0)
  }
  const toSum = sumWindow(endMonth)
  const fromSum = sumWindow(addMonths(endMonth, -12 * years))
  if (fromSum <= 0 || toSum <= 0) return null
  return { cagr: Math.pow(toSum / fromSum, 1 / years) - 1, fromSum, toSum, years }
}

export function summarizeHistory(txs: HistoryTx[], o: HistoryOptions): HistorySummary {
  const currentMonth = monthKey(o.today)
  const windowEnd = addMonths(currentMonth, -1)
  const start24 = addMonths(windowEnd, -23)
  const start12 = addMonths(windowEnd, -11)
  const housing = new Set(o.housingCategoryIds)

  // Nunca usa transações futuras (parcelas lançadas adiante).
  const past = txs.filter((t) => t.date.slice(0, 10) <= o.today)
  const inWindow = past.filter((t) => {
    const m = monthKey(t.date)
    return m >= start24 && m <= windowEnd
  })

  const outliers: OutlierItem[] = []
  const droppedTx = new Set<number>()
  if (o.ignoreOutliers && o.outlierRule === "transaction") {
    for (const t of inWindow) {
      if (isSpending(t) && Math.abs(t.amount) >= o.outlierTxThreshold) {
        droppedTx.add(t.trans_id)
        outliers.push({
          kind: "transaction",
          month: monthKey(t.date),
          amount: Math.abs(t.amount),
          trans_id: t.trans_id,
          description: t.description,
        })
      }
    }
  }

  const months: MonthPoint[] = monthRange(start24, windowEnd).map((month) => ({
    month,
    salary: 0,
    income: 0,
    spending: 0,
    nonHousingSpending: 0,
    housingSpending: 0,
    contribution: 0,
    outlier: false,
  }))
  const byMonth = new Map(months.map((m) => [m.month, m]))

  for (const t of inWindow) {
    const mp = byMonth.get(monthKey(t.date))
    if (!mp) continue
    const amt = Math.abs(t.amount)
    if (t.category_id === SALARY_CATEGORY_ID) mp.salary += amt
    if (isIncome(t)) mp.income += amt
    if (isSpending(t) && !droppedTx.has(t.trans_id)) {
      mp.spending += amt
      if (t.category_id != null && housing.has(t.category_id)) mp.housingSpending += amt
      else mp.nonHousingSpending += amt
    }
  }
  for (const mp of months) mp.contribution = mp.income - mp.spending

  if (o.ignoreOutliers && o.outlierRule === "month") {
    const last12 = months.filter((m) => m.month >= start12)
    const med = median(last12.map((m) => m.nonHousingSpending))
    for (const mp of months) {
      if (med > 0 && mp.nonHousingSpending > o.outlierMonthFactor * med) {
        mp.outlier = true
        outliers.push({ kind: "month", month: mp.month, amount: mp.nonHousingSpending })
      }
    }
  }

  const usable = (from: string) => months.filter((m) => m.month >= from && !m.outlier)
  const spend12 = usable(start12)
  const stat = o.spendingStat === "median" ? median : mean
  const contribFrom = o.contributionWindowMonths === 24 ? start24 : start12
  const cagr = salaryCagr(past, windowEnd, o.salaryCagrYears)

  const outlierDesc = !o.ignoreOutliers
    ? "sem exclusão de outliers"
    : o.outlierRule === "transaction"
      ? `excluindo débitos individuais ≥ R$ ${o.outlierTxThreshold.toLocaleString("pt-BR")}`
      : `excluindo meses com gasto sem moradia > ${o.outlierMonthFactor}× a mediana`

  return {
    windowStart: start12,
    windowEnd,
    months,
    salaryMonthlyAvg12: mean(months.filter((m) => m.month >= start12).map((m) => m.salary)),
    salaryCagr: cagr?.cagr ?? null,
    salaryCagrBasis: cagr ? { fromSum: cagr.fromSum, toSum: cagr.toSum, years: cagr.years } : null,
    nonHousingSpendingMonthly: stat(spend12.map((m) => m.nonHousingSpending)),
    housingSpendingMonthly: mean(spend12.map((m) => m.housingSpending)),
    contributionMonthlyAvg: mean(usable(contribFrom).map((m) => m.contribution)),
    outliers,
    provenance: {
      salary: `SUM(ABS(amount)) de transaction ⋈ re_category_transaction com category_id = 47, ${start12} a ${windowEnd}, ÷ 12`,
      salaryCagr: `(Σ salário 12m até ${windowEnd} ÷ Σ salário 12m até ${addMonths(windowEnd, -12 * o.salaryCagrYears)})^(1/${o.salaryCagrYears}) − 1, categoria 47`,
      nonHousingSpending: `${o.spendingStat === "median" ? "Mediana" : "Média"} mensal de ABS(amount) com type = 'debit', category_id ≠ 21 e fora de {${o.housingCategoryIds.join(", ")}} (moradia), ${start12} a ${windowEnd}, ${outlierDesc}`,
      housingSpending: `Média mensal de débitos nas categorias {${o.housingCategoryIds.join(", ")}}, ${start12} a ${windowEnd}`,
      contribution: `Média mensal de (créditos fora de 21/49) − (débitos fora de 21), ${contribFrom} a ${windowEnd} (${o.contributionWindowMonths} meses), ${outlierDesc}`,
    },
  }
}
