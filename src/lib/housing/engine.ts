/**
 * Motor de cálculo do "Próximo imóvel" — funções puras, sem I/O.
 *
 * Convenções:
 *  - Valores em R$ nominais; taxas como fração (0.0095 = 0,95%).
 *  - X = valor retirado para compor a entrada: do fundo casa (padrão) ou de todos
 *    os investimentos (`downPaymentSource = "all"`).
 *    X < 0 significa que parte do caixa da venda (+FGTS) volta para os investimentos.
 *  - `invested` NÃO inclui o FGTS. Para a regra 2 o FGTS conta como investido
 *    enquanto não for usado na entrada (como na planilha de objetivos).
 *  - A reserva líquida é um subconjunto do investido. Retiradas saem primeiro da
 *    parte não-reserva; depósitos (X < 0) entram na reserva.
 */

export type CondoIptu =
  | { mode: "fixed"; monthly: number }
  | { mode: "pct"; annualPct: number }

export interface Assumptions {
  brokeragePct: number
  purchaseCostsPct: number
  interestMonthly: number
  insuranceMonthly: number
  ltvMax: number
  maxInstallmentGrossPct: number
  condoIptu: CondoIptu
  reserveMonths: number
  investedTargetPct: number
  useFgts: boolean
  /**
   * Base do patrimônio da regra 2. "net" (padrão): investido + imóvel − dívida + carro.
   * "gross": investido + imóvel + carro, sem descontar dívida (como na planilha).
   */
  netWorthBasis?: "net" | "gross"
  /** De onde pode sair dinheiro para a entrada além da venda e do FGTS. Padrão: fundo casa. */
  downPaymentSource?: "house_fund" | "all"
}

export interface Position {
  /** Investimentos sem o FGTS e sem o fundo casa. */
  invested: number
  /** Dinheiro já separado para a casa (conta como investido na regra 2). */
  houseFund?: number
  liquidReserve: number
  currentHomeValue: number
  currentHomeDebt: number
  carValue: number
  fgtsBalance: number
}

export interface Flows {
  /** Renda líquida mensal do casal. */
  netIncomeMonthly: number
  /**
   * Aporte que a regra 1 protege: % do meu salário para investimentos + aporte da parceira.
   * A parcela do aporte destinada à casa não entra aqui (cabe no orçamento de moradia).
   */
  targetContributionMonthly: number
  /** Gastos médios sem moradia. */
  nonHousingSpendingMonthly: number
  /** Renda bruta (para o limite de 30% do banco). */
  grossIncomeMonthly: number
}

export interface Scenario {
  assumptions: Assumptions
  position: Position
  flows: Flows
  /** Prazo do financiamento em meses (já limitado pela regra 3). */
  termMonths: number
}

export type RuleId =
  | "r1_budget"
  | "r2_invested"
  | "r3_term"
  | "r4_reserve"
  | "bank_ltv"
  | "bank_dti"

export const RULE_LABELS: Record<RuleId, string> = {
  r1_budget: "Regra 1 — aporte não cai",
  r2_invested: "Regra 2 — investido ≥ meta do patrimônio",
  r3_term: "Regra 3 — quitação até o prazo",
  r4_reserve: "Regra 4 — reserva em meses de gasto",
  bank_ltv: "Banco — financiamento ≤ LTV",
  bank_dti: "Banco — parcela ≤ % da renda bruta",
}

export interface RuleStatus {
  id: RuleId
  ok: boolean
  /** Folga (positiva) ou falta (negativa). */
  slack: number
  unit: "R$" | "R$/mês" | "meses"
}

export interface Evaluation {
  price: number
  withdrawal: number
  /** Regra que limitou a retirada dos investimentos. */
  withdrawalCappedBy: RuleId | null
  saleProceeds: number
  fgtsUsed: number
  downPayment: number
  purchaseCosts: number
  financed: number
  firstInstallment: number
  condoIptuMonthly: number
  housingCostMonthly: number
  housingBudgetMonthly: number
  investedBefore: number
  investedAfter: number
  reserveAfter: number
  reserveRequired: number
  netWorthBefore: number
  netWorthAfter: number
  investedPctBefore: number
  investedPctAfter: number
  termMonths: number
  rules: RuleStatus[]
  feasible: boolean
  failing: RuleId[]
}

const EPS = 0.005

export function saleProceeds(a: Assumptions, p: Position): number {
  return p.currentHomeValue * (1 - a.brokeragePct) - p.currentHomeDebt
}

export function condoIptuMonthly(a: Assumptions, price: number): number {
  return a.condoIptu.mode === "fixed" ? a.condoIptu.monthly : (price * a.condoIptu.annualPct) / 12
}

/** Primeira parcela SAC: amortização + juros + seguro sobre o saldo. */
export function sacFirstInstallment(
  financed: number,
  termMonths: number,
  interestMonthly: number,
  insuranceMonthly: number
): number {
  if (financed <= 0) return 0
  if (termMonths <= 0) return Infinity
  return financed / termMonths + financed * (interestMonthly + insuranceMonthly)
}

/** Meses entre (y1,m1) e (y2,m2), com m em 1..12. */
export function monthsBetween(y1: number, m1: number, y2: number, m2: number): number {
  return (y2 - y1) * 12 + (m2 - m1)
}

export function housingBudget(f: Flows): number {
  return f.netIncomeMonthly - f.targetContributionMonthly - f.nonHousingSpendingMonthly
}

interface Ctx {
  price: number
  cash: number
  costs: number
  condo: number
  k: number
  I: number
  /** Fundo casa. */
  H: number
  /** Retirada máxima permitida para a entrada. */
  W: number
  /** Retiradas podem atingir a reserva (modo "all"). */
  reserveExposed: boolean
  /** FGTS que continua investido depois da compra (0 se usado na entrada). */
  fgtsKept: number
  R: number
  /** Patrimônio líquido depois (independe de X). */
  netWorthAfterNet: number
  carValue: number
  gross: boolean
  s: Scenario
}

function ctxFor(price: number, s: Scenario): Ctx {
  const { assumptions: a, position: p } = s
  const S = saleProceeds(a, p)
  const fgts = a.useFgts ? p.fgtsBalance : 0
  const cash = S + fgts
  const costs = price * a.purchaseCostsPct
  const k = s.termMonths > 0 ? 1 / s.termMonths + a.interestMonthly + a.insuranceMonthly : 0
  return {
    price,
    cash,
    costs,
    condo: condoIptuMonthly(a, price),
    k,
    I: p.invested,
    H: p.houseFund ?? 0,
    W: a.downPaymentSource === "all" ? p.invested + (p.houseFund ?? 0) : (p.houseFund ?? 0),
    reserveExposed: a.downPaymentSource === "all",
    fgtsKept: a.useFgts ? 0 : p.fgtsBalance,
    R: Math.min(p.liquidReserve, p.invested),
    // Independe de X: (I − X + FGTS mantido) + (P − fin) + carro, com P − fin = caixa + X − custos.
    netWorthAfterNet: p.invested + (p.houseFund ?? 0) + p.fgtsBalance + S + p.carValue - costs,
    carValue: p.carValue,
    gross: s.assumptions.netWorthBasis === "gross",
    s,
  }
}

/** Patrimônio depois da compra na base escolhida. */
function netWorthAt(c: Ctx, x: number) {
  return c.gross ? c.I + c.H - x + c.fgtsKept + c.price + c.carValue : c.netWorthAfterNet
}

/** Maior X que mantém investido ≥ t × patrimônio (regra 2 é linear em X). */
function r2Cap(c: Ctx, t: number) {
  const base = c.I + c.H + c.fgtsKept // investido depois = base − X
  if (!c.gross) return base - t * c.netWorthAfterNet
  // (base − X) ≥ t (base − X + P + carro)  ⇔  X ≤ base − t (P + carro) / (1 − t)
  if (t >= 1) return c.price + c.carValue > 0 ? -Infinity : base
  return base - (t * (c.price + c.carValue)) / (1 - t)
}

function financedAt(c: Ctx, x: number) {
  return Math.max(0, c.price + c.costs - c.cash - x)
}
function reserveAt(c: Ctx, x: number) {
  if (x < 0) return c.R - x // caixa da venda reforça a reserva
  return c.reserveExposed ? Math.min(c.R, c.I + c.H - x) : c.R
}
function r4SlackAt(c: Ctx, x: number) {
  const { assumptions: a, flows: f } = c.s
  const cost = financedAt(c, x) * c.k + c.condo
  return reserveAt(c, x) - a.reserveMonths * (f.nonHousingSpendingMonthly + cost)
}

/**
 * Maior X que respeita as regras 2 e 4 (maximiza a entrada).
 * A folga da regra 4 é linear por partes em X (quebras em 0 e I − R),
 * então a raiz em cada segmento é exata.
 */
export interface Withdrawal {
  x: number
  r2ok: boolean
  r4ok: boolean
  /** Regra que impediu tirar mais dos investimentos (null = limitado só pelo saldo/preço). */
  cappedBy: "r2_invested" | "r4_reserve" | null
}

export function chooseWithdrawal(price: number, s: Scenario): Withdrawal {
  const c = ctxFor(price, s)
  const t = s.assumptions.investedTargetPct
  const xLo = -c.cash // no máximo devolve todo o caixa aos investimentos
  const xHiCash = Math.min(c.W, price + c.costs - c.cash) // financiamento ≥ 0
  const xHi2 = Math.min(xHiCash, r2Cap(c, t))

  if (xHi2 < xLo - EPS) {
    // Regra 2 impossível: devolver tudo aos investimentos é o mais perto.
    const x = Math.min(xLo, xHiCash)
    return { x, r2ok: false, r4ok: r4SlackAt(c, x) >= -EPS, cappedBy: "r2_invested" }
  }

  const hi = Math.max(xLo, xHi2)
  const pts = [xLo, hi, 0, c.I + c.H - c.R]
    .filter((v) => v >= xLo && v <= hi)
    .sort((a, b) => b - a)
  const uniq = pts.filter((v, i) => i === 0 || Math.abs(v - pts[i - 1]) > 1e-9)

  const cap2 = xHi2 < xHiCash - EPS ? ("r2_invested" as const) : null
  if (r4SlackAt(c, uniq[0]) >= -EPS) return { x: uniq[0], r2ok: true, r4ok: true, cappedBy: cap2 }
  for (let i = 0; i < uniq.length - 1; i++) {
    const b = uniq[i]
    const a = uniq[i + 1]
    const fb = r4SlackAt(c, b)
    const fa = r4SlackAt(c, a)
    if (fa >= -EPS) {
      const root = a + ((b - a) * fa) / (fa - fb)
      return { x: Math.max(a, Math.min(b, root)), r2ok: true, r4ok: true, cappedBy: "r4_reserve" }
    }
  }
  // Regra 4 impossível: escolhe o X que minimiza a falta.
  let best = uniq[0]
  for (const v of uniq) if (r4SlackAt(c, v) > r4SlackAt(c, best)) best = v
  return { x: best, r2ok: true, r4ok: false, cappedBy: "r4_reserve" }
}

export function evaluate(price: number, s: Scenario): Evaluation {
  const { assumptions: a, position: p, flows: f } = s
  const c = ctxFor(price, s)
  const { x, cappedBy } = chooseWithdrawal(price, s)
  const S = saleProceeds(a, p)
  const fgtsUsed = a.useFgts ? p.fgtsBalance : 0
  const financed = financedAt(c, x)
  const installment = s.termMonths > 0 ? financed * c.k : financed > 0 ? Infinity : 0
  const housingCost = installment + c.condo
  const budget = housingBudget(f)
  const investedBefore = p.invested + c.H + p.fgtsBalance
  const investedAfter = p.invested + c.H - x + c.fgtsKept
  const reserveAfter = reserveAt(c, x)
  const reserveRequired = a.reserveMonths * (f.nonHousingSpendingMonthly + housingCost)
  const netWorthBefore =
    investedBefore + p.currentHomeValue + p.carValue - (c.gross ? 0 : p.currentHomeDebt)
  const netWorthAfter = netWorthAt(c, x)

  const rules: RuleStatus[] = [
    { id: "r1_budget", slack: budget - housingCost, unit: "R$/mês", ok: false },
    {
      id: "r2_invested",
      slack: investedAfter - a.investedTargetPct * netWorthAfter,
      unit: "R$",
      ok: false,
    },
    {
      id: "r3_term",
      slack: financed <= EPS ? s.termMonths : s.termMonths > 0 ? 0 : -1,
      unit: "meses",
      ok: false,
    },
    { id: "r4_reserve", slack: reserveAfter - reserveRequired, unit: "R$", ok: false },
    { id: "bank_ltv", slack: a.ltvMax * price - financed, unit: "R$", ok: false },
    {
      id: "bank_dti",
      slack: a.maxInstallmentGrossPct * f.grossIncomeMonthly - installment,
      unit: "R$/mês",
      ok: false,
    },
  ]
  for (const r of rules) r.ok = r.slack >= -EPS
  const failing = rules.filter((r) => !r.ok).map((r) => r.id)

  return {
    price,
    withdrawal: x,
    withdrawalCappedBy: cappedBy,
    saleProceeds: S,
    fgtsUsed,
    downPayment: S + fgtsUsed + x,
    purchaseCosts: c.costs,
    financed,
    firstInstallment: installment,
    condoIptuMonthly: c.condo,
    housingCostMonthly: housingCost,
    housingBudgetMonthly: budget,
    investedBefore,
    investedAfter,
    reserveAfter,
    reserveRequired,
    netWorthBefore,
    netWorthAfter,
    investedPctBefore: netWorthBefore > 0 ? investedBefore / netWorthBefore : 0,
    investedPctAfter: netWorthAfter > 0 ? investedAfter / netWorthAfter : 0,
    termMonths: s.termMonths,
    rules,
    feasible: failing.length === 0,
    failing,
  }
}

export interface MaxPriceResult {
  maxPrice: number
  /** Nenhum preço > 0 cabe. */
  none: boolean
  evaluation: Evaluation
  /** Regras que falham logo acima do máximo ("regra que trava"). */
  limiting: RuleId[]
}

const PRICE_CEILING = 1e9
const X_DEPENDENT: RuleId[] = ["r1_budget", "bank_ltv", "bank_dti"]

/**
 * Regras que travam: as que falham, mais a regra (2 ou 4) que limitou a retirada
 * quando a falha é de uma regra que mais entrada resolveria (1, LTV, parcela).
 */
export function limitingRules(ev: Evaluation): RuleId[] {
  const out = [...ev.failing]
  if (
    ev.withdrawalCappedBy &&
    !out.includes(ev.withdrawalCappedBy) &&
    out.some((r) => X_DEPENDENT.includes(r))
  ) {
    out.push(ev.withdrawalCappedBy)
  }
  return out
}

/** Busca binária do maior preço P que cumpre todas as regras (precisão R$ 1). */
export function findMaxPrice(s: Scenario): MaxPriceResult {
  const feasible = (p: number) => evaluate(p, s).feasible
  if (!feasible(0)) {
    const ev = evaluate(0, s)
    return { maxPrice: 0, none: true, evaluation: ev, limiting: limitingRules(ev) }
  }
  let lo = 0
  let hi = 500_000
  while (feasible(hi)) {
    lo = hi
    hi *= 2
    if (hi > PRICE_CEILING) {
      const ev = evaluate(PRICE_CEILING, s)
      return { maxPrice: PRICE_CEILING, none: false, evaluation: ev, limiting: [] }
    }
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2
    if (feasible(mid)) lo = mid
    else hi = mid
  }
  const maxPrice = Math.floor(lo)
  const above = evaluate(maxPrice + Math.max(1000, maxPrice * 0.002), s)
  return {
    maxPrice,
    none: maxPrice <= 0,
    evaluation: evaluate(maxPrice, s),
    limiting: limitingRules(above),
  }
}

export interface TermAlert {
  /** Imóvel máximo se o prazo fosse o máximo do banco. */
  maxPriceWithBankTerm: number
  bankTermMonths: number
}

/**
 * Se a quitação até o prazo-limite (regra 3) reduz o imóvel máximo em relação
 * ao prazo máximo do banco, devolve o alerta.
 */
export function termAlert(s: Scenario, bankMaxTermMonths: number, base?: MaxPriceResult): TermAlert | null {
  if (bankMaxTermMonths <= s.termMonths) return null
  const current = base ?? findMaxPrice(s)
  const longer = findMaxPrice({ ...s, termMonths: bankMaxTermMonths })
  if (longer.maxPrice > current.maxPrice + 1000) {
    return { maxPriceWithBankTerm: longer.maxPrice, bankTermMonths: bankMaxTermMonths }
  }
  return null
}

/**
 * Quanto de dinheiro extra (no fundo casa, ou em investido+reserva no modo "all") seria preciso
 * para o preço-alvo caber. null = nem com R$ 100 mi (ex.: regra 1/banco travam).
 */
export function extraCashNeeded(targetPrice: number, s: Scenario): number | null {
  // Modo fundo casa: o extra entra no fundo casa. Modo "all": nos investimentos e na reserva.
  const all = s.assumptions.downPaymentSource === "all"
  const withExtra = (d: number): Scenario => ({
    ...s,
    position: all
      ? { ...s.position, invested: s.position.invested + d, liquidReserve: s.position.liquidReserve + d }
      : { ...s.position, houseFund: (s.position.houseFund ?? 0) + d },
  })
  const ok = (d: number) => evaluate(targetPrice, withExtra(d)).feasible
  if (ok(0)) return 0
  let hi = 10_000
  while (!ok(hi)) {
    hi *= 2
    if (hi > 1e8) return null
  }
  let lo = 0
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2
    if (ok(mid)) hi = mid
    else lo = mid
  }
  return Math.ceil(hi)
}
