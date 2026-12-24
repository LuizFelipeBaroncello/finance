import type { BankSource, TransactionKind } from "./types"

export type MatchableRule = {
  rule_id: number
  pattern: string
  category_id: number
  priority?: number | null
}

/**
 * Normaliza texto para comparar descrições e padrões: minúsculas, sem acento e
 * com espaços colapsados. Assim "FARMÁCIA" casa com a regra "farmacia".
 */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * Ordem de avaliação determinística: prioridade maior primeiro; no empate, o
 * padrão mais longo (mais específico) vence; depois a regra mais nova.
 * Antes o desempate dependia da ordem que o banco devolvia, então duas regras
 * com o mesmo padrão (ou "uber" vs "uber eats") podiam alternar a categoria.
 */
export function sortRules<T extends MatchableRule>(rules: T[]): T[] {
  return [...rules].sort((a, b) => {
    const pa = a.priority ?? 0
    const pb = b.priority ?? 0
    if (pb !== pa) return pb - pa
    const la = normalizeText(a.pattern).length
    const lb = normalizeText(b.pattern).length
    if (lb !== la) return lb - la
    return b.rule_id - a.rule_id
  })
}

/** Primeira regra (já ordenada por sortRules) cujo padrão aparece na descrição. */
export function findMatchingRule<T extends MatchableRule>(description: string, sortedRules: T[]): T | null {
  const text = normalizeText(description)
  for (const rule of sortedRules) {
    const pattern = normalizeText(rule.pattern ?? "")
    if (pattern && text.includes(pattern)) return rule
  }
  return null
}

export function isCreditSource(source: BankSource): boolean {
  return source === "nubank_credit" || source === "bradesco_credit"
}

/**
 * Tipo sugerido pelo sinal do valor bruto.
 * - Cartão (convenção do CSV): positivo = compra (despesa), negativo = estorno
 *   ou crédito na fatura (receita). Antes tudo do cartão virava despesa, então
 *   um estorno somava como gasto.
 * - Conta: positivo = entrada, negativo = saída.
 */
export function suggestTypeFromAmount(source: BankSource, rawAmount: number): TransactionKind {
  if (isCreditSource(source)) return rawAmount < 0 ? "credit" : "debit"
  return rawAmount > 0 ? "credit" : "debit"
}

/** Linhas de cartão que são pagamento da própria fatura e não devem entrar. */
export function isCardBillPayment(description: string): boolean {
  const text = normalizeText(description)
  return text.includes("pagamento recebido") || text.includes("pagamento de fatura")
}
