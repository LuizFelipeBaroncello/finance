import { describe, expect, it } from "vitest"
import {
  findMatchingRule,
  isCardBillPayment,
  normalizeText,
  sortRules,
  suggestTypeFromAmount,
} from "./rules"

describe("normalizeText", () => {
  it("tira acento, caixa e espaços extras", () => {
    expect(normalizeText("  FARMÁCIA   São João ")).toBe("farmacia sao joao")
  })
})

describe("sortRules + findMatchingRule", () => {
  const rules = [
    { rule_id: 1, pattern: "uber", category_id: 10, priority: 0 },
    { rule_id: 2, pattern: "uber eats", category_id: 20, priority: 0 },
    { rule_id: 3, pattern: "savas", category_id: 30, priority: 0 },
    { rule_id: 4, pattern: "Savas", category_id: 40, priority: 0 },
    { rule_id: 5, pattern: "mercado", category_id: 50, priority: 5 },
  ]
  const sorted = sortRules(rules)

  it("padrão mais específico vence no empate de prioridade", () => {
    expect(findMatchingRule("UBER EATS *PEDIDO", sorted)?.category_id).toBe(20)
    expect(findMatchingRule("Dl *Uberrides", sorted)?.category_id).toBe(10)
  })

  it("padrões repetidos: a regra mais nova vence, sempre a mesma", () => {
    expect(findMatchingRule("Savas Bar", sorted)?.rule_id).toBe(4)
  })

  it("prioridade maior vence mesmo com padrão mais curto", () => {
    expect(findMatchingRule("Uber Mercado", sorted)?.rule_id).toBe(5)
  })

  it("casa sem acento", () => {
    const r = sortRules([{ rule_id: 9, pattern: "farmacia", category_id: 1, priority: 0 }])
    expect(findMatchingRule("DROGARIA E FARMÁCIA", r)?.rule_id).toBe(9)
  })

  it("sem match devolve null", () => {
    expect(findMatchingRule("Algo novo", sorted)).toBeNull()
  })
})

describe("suggestTypeFromAmount", () => {
  it("cartão: compra é despesa, estorno é receita", () => {
    expect(suggestTypeFromAmount("nubank_credit", 50)).toBe("debit")
    expect(suggestTypeFromAmount("nubank_credit", -50)).toBe("credit")
  })
  it("conta: sinal direto", () => {
    expect(suggestTypeFromAmount("nubank_debit", 100)).toBe("credit")
    expect(suggestTypeFromAmount("nubank_debit", -100)).toBe("debit")
  })
})

describe("isCardBillPayment", () => {
  it("reconhece pagamento da fatura", () => {
    expect(isCardBillPayment("Pagamento recebido")).toBe(true)
    expect(isCardBillPayment("Angeloni Super Loja")).toBe(false)
  })
})
