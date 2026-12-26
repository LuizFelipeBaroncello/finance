import type { Investment, InvestmentTransaction } from "pluggy-sdk"
import { describe, expect, it } from "vitest"
import { mapInvestment, mapInvestmentTransaction } from "./investments"

const inv = (over: Partial<Investment>) =>
  ({
    id: "i-1", itemId: "item-1", type: "FIXED_INCOME", subtype: "CDB", name: "CDB Banco Exemplo", currencyCode: "BRL",
    balance: 1095.456, amount: 1120, amountOriginal: 1000, amountProfit: 120, taxes: 24.5, taxes2: null,
    code: null, isin: null, issuer: "Banco Exemplo", institution: null, quantity: 1, rate: 110, rateType: "CDI",
    fixedAnnualRate: null, lastMonthRate: null, lastTwelveMonthsRate: null, status: "ACTIVE",
    purchaseDate: new Date("2026-03-10T00:00:00Z"), issueDate: null, dueDate: new Date("2028-03-10T00:00:00Z"),
    date: new Date("2026-12-24T00:00:00Z"),
    ...over,
  }) as Investment

describe("posição do Pluggy", () => {
  it("usa o valor líquido de hoje e o que foi aplicado", () => {
    expect(mapInvestment(inv({}))).toMatchObject({
      asset_class: "fixed", balance: 1095.46, invested: 1000, taxes: 24.5, rate: 110, rate_type: "CDI",
      purchase_date: "2026-03-10", due_date: "2028-03-10", position_date: "2026-12-24", is_closed: false,
    })
  })

  it("deduz o aplicado pelo ganho; sem nenhum dos dois fica sem saber", () => {
    expect(mapInvestment(inv({ amountOriginal: null })).invested).toBe(1000)
    expect(mapInvestment(inv({ amountOriginal: null, amount: null, amountProfit: 95.456 })).invested).toBe(1000)
    expect(mapInvestment(inv({ amountOriginal: null, amountProfit: null })).invested).toBeNull()
  })

  it("agrupa ação e ETF em variável, fundo e previdência em fundos", () => {
    const classOf = (type: Investment["type"]) => mapInvestment(inv({ type })).asset_class
    expect([classOf("EQUITY"), classOf("ETF")]).toEqual(["variable", "variable"])
    expect([classOf("MUTUAL_FUND"), classOf("SECURITY"), classOf("COE")]).toEqual(["funds", "funds", "funds"])
  })

  it("encerra a resgatada e a zerada", () => {
    expect(mapInvestment(inv({ status: "TOTAL_WITHDRAWAL" })).is_closed).toBe(true)
    expect(mapInvestment(inv({ balance: 0 })).is_closed).toBe(true)
  })
})

describe("movimento de investimento", () => {
  const tx = (over: Partial<InvestmentTransaction>) =>
    ({
      id: "t-1", type: "SELL", movementType: "DEBIT", amount: 500, netAmount: null, quantity: 5, description: "Resgate",
      date: new Date("2026-12-10T00:00:00Z"), tradeDate: null, ...over,
    }) as InvestmentTransaction

  it("o sinal vem do sentido, não do valor", () => {
    expect(mapInvestmentTransaction(tx({}), 9)).toMatchObject({ investment_id: 9, amount: -500, date: "2026-12-10" })
    expect(mapInvestmentTransaction(tx({ amount: -500 }), 9)!.amount).toBe(-500)
    expect(mapInvestmentTransaction(tx({ type: "BUY", movementType: "CREDIT", netAmount: 510 }), 9)!.amount).toBe(510)
  })

  it("sem valor não vira movimento", () => {
    expect(mapInvestmentTransaction(tx({ amount: null }), 9)).toBeNull()
  })
})
