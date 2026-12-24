import { describe, expect, it } from "vitest"
import { parseAmount, parseCsvContent } from "./index"

describe("parseAmount", () => {
  it("formato Nubank", () => {
    expect(parseAmount("-123.45")).toBe(-123.45)
    expect(parseAmount("1234.5")).toBe(1234.5)
  })
  it("formato brasileiro com milhar", () => {
    expect(parseAmount("1.234,56")).toBe(1234.56)
    expect(parseAmount("-2.000,00")).toBe(-2000)
    expect(parseAmount("12,90")).toBe(12.9)
  })
})

describe("parseCsvContent", () => {
  it("Bradesco com valor acima de mil", () => {
    const csv = 'data,moeda,descricao,valor\n"10/12/2026","","LOJA X","1.234,56"'
    const [row] = parseCsvContent("bradesco_credit", csv)
    expect(row).toEqual({ date: "2026-12-10", description: "LOJA X", amount: 1234.56, rawAmount: 1234.56 })
  })
  it("Nubank crédito mantém estorno negativo e tira pagamento da fatura", () => {
    const csv = "date,category,title,amount\n2026-12-10,,Loja,50.00\n2026-12-11,,Estorno Loja,-50.00\n2026-12-12,,Pagamento recebido,-500.00"
    const rows = parseCsvContent("nubank_credit", csv)
    expect(rows.map((r) => r.rawAmount)).toEqual([50, -50])
  })
})
