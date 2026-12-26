import type { Transaction } from "pluggy-sdk"
import { describe, expect, it, vi } from "vitest"
import type { AdminClient } from "@/lib/supabase/admin"
import type { PluggyApi } from "./staging"
import { handleEvent, parseEvent, processEvent, type PluggyEvent } from "./webhook"

const LINK = {
  pluggy_account_id: "pa-1",
  item_id: "item-1",
  client_id: 2,
  account_id: 10 as number | null,
  type: "BANK",
  import_from: "2026-12-01",
}

type Call = { table: string; method: string; args: unknown[] }

/** Imita o encadeamento do supabase-js: cada tabela devolve um resultado fixo. */
function fakeAdmin(tables: Record<string, unknown>) {
  const calls: Call[] = []
  const rpc = vi.fn(async () => ({ data: [{ inserted: 1, updated: 0 }], error: null }))
  const from = (table: string) => {
    const result = { data: tables[table] ?? [], error: null }
    const builder: unknown = new Proxy({}, {
      get(_, method: string) {
        if (method === "then") {
          return (resolve: (v: unknown) => void) => resolve(result)
        }
        return (...args: unknown[]) => {
          calls.push({ table, method, args })
          if (method === "maybeSingle") {
            const rows = result.data as unknown[]
            return Promise.resolve({ data: rows[0] ?? null, error: null })
          }
          return builder
        }
      },
    })
    return builder
  }
  return { admin: { from, rpc } as unknown as AdminClient, rpc, calls }
}

function fakePluggy(transactions: Partial<Transaction>[] = []) {
  return {
    fetchItem: vi.fn(),
    fetchAccounts: vi.fn(),
    fetchAccount: vi.fn(async () => ({ name: "Cartão novo", type: "CREDIT", number: "1234" })),
    fetchAllTransactions: vi.fn(async () => transactions),
    fetchInvestments: vi.fn(async () => ({ results: [], page: 1, total: 0, totalPages: 1 })),
    fetchAllInvestmentTransactions: vi.fn(async () => []),
  }
}

const tx = (over: Partial<Transaction>): Partial<Transaction> => ({
  id: "t-1",
  description: "MERCADO",
  amount: 10.5,
  amountInAccountCurrency: null,
  type: "DEBIT",
  date: new Date("2026-12-10T12:00:00Z"),
  ...over,
})

const event = (over: Partial<PluggyEvent>): PluggyEvent => ({
  eventId: "e-1",
  event: "transactions/created",
  itemId: "item-1",
  accountId: "pa-1",
  transactionsCreatedAtFrom: "2026-12-10T00:00:00.000Z",
  ...over,
})

const run = (admin: AdminClient, pluggy: ReturnType<typeof fakePluggy>, e: PluggyEvent) =>
  handleEvent(admin, pluggy as unknown as PluggyApi, e)

describe("handleEvent", () => {
  it("quando o banco atualiza, busca os investimentos do item conhecido", async () => {
    const { admin } = fakeAdmin({ pluggy_item: [{ item_id: "item-1", client_id: 2 }] })
    const pluggy = fakePluggy()
    const e = event({ event: "item/updated", accountId: undefined })
    expect(await run(admin, pluggy, e)).toBe("processed")
    expect(pluggy.fetchInvestments).toHaveBeenCalledWith("item-1", undefined, { page: 1, pageSize: 500 })
    const unknown = fakePluggy()
    expect(await run(fakeAdmin({}).admin, unknown, e)).toBe("unlinked")
    expect(unknown.fetchInvestments).not.toHaveBeenCalled()
  })

  it("grava em staging as transações criadas, classificadas pelas regras do cliente", async () => {
    const { admin, rpc, calls } = fakeAdmin({
      pluggy_account: [LINK],
      classification_rule: [
        { rule_id: 1, pattern: "merc", category_id: 6, priority: 0 },
        { rule_id: 2, pattern: "mercado", category_id: 7, priority: 0 },
      ],
      account: [{ account_id: 11, transfer_keywords: ["pix joao"] }],
    })
    const pluggy = fakePluggy([
      tx({}),
      tx({ id: "t-2", description: "PIX JOAO", type: "CREDIT", amount: 5 }),
      tx({ id: "t-3", description: "STORE US", amount: 10, amountInAccountCurrency: 54.321 }),
      tx({ id: "t-4", description: "ANTIGA", date: new Date("2026-11-30T12:00:00Z") }),
    ])

    expect(await run(admin, pluggy, event({}))).toBe("processed")
    expect(pluggy.fetchAllTransactions).toHaveBeenCalledWith("pa-1", {
      createdAtFrom: "2026-12-10T00:00:00.000Z",
    })
    expect(rpc).toHaveBeenCalledWith("stage_pluggy_transactions", {
      p_pluggy_account_id: "pa-1",
      p_rows: [
        { id: "t-1", date: "2026-12-10", description: "MERCADO", amount: 10.5, type: "debit", category_id: 7 },
        { id: "t-2", date: "2026-12-10", description: "PIX JOAO", amount: 5, type: "transfer", category_id: null },
        { id: "t-3", date: "2026-12-10", description: "STORE US", amount: 54.32, type: "debit", category_id: null },
      ],
    })
    // A service_role ignora RLS: sem este filtro, regras de outro cliente vazariam.
    for (const table of ["classification_rule", "account"]) {
      expect(calls).toContainEqual({ table, method: "eq", args: ["client_id", 2] })
    }
  })

  it("no cartão, estorno é receita, o pagamento da fatura fica de fora e a data é a de Brasília", async () => {
    const { admin, rpc } = fakeAdmin({ pluggy_account: [{ ...LINK, type: "CREDIT" }] })
    const pluggy = fakePluggy([
      tx({ id: "t-1", description: "LOJA", date: new Date("2026-12-11T01:00:00Z") }),
      tx({ id: "t-2", description: "ESTORNO LOJA", type: "CREDIT", amount: -30 }),
      tx({ id: "t-3", description: "Pagamento recebido", type: "CREDIT", amount: -900 }),
    ])
    expect(await run(admin, pluggy, event({}))).toBe("processed")
    expect(rpc).toHaveBeenCalledWith("stage_pluggy_transactions", {
      p_pluggy_account_id: "pa-1",
      p_rows: [
        { id: "t-1", date: "2026-12-10", description: "LOJA", amount: 10.5, type: "debit", category_id: null },
        { id: "t-2", date: "2026-12-10", description: "ESTORNO LOJA", amount: 30, type: "credit", category_id: null },
      ],
    })
  })

  it("busca por id as transações atualizadas", async () => {
    const { admin } = fakeAdmin({ pluggy_account: [LINK] })
    const pluggy = fakePluggy([tx({})])
    const e = event({ event: "transactions/updated", transactionIds: ["t-1", "t-2"] })
    expect(await run(admin, pluggy, e)).toBe("processed")
    expect(pluggy.fetchAllTransactions).toHaveBeenCalledWith("pa-1", { ids: ["t-1", "t-2"] })
  })

  it("descarta do staging as transações apagadas pelo banco", async () => {
    const { admin, rpc } = fakeAdmin({ pluggy_account: [LINK] })
    const e = event({ event: "transactions/deleted", transactionIds: ["t-1"] })
    expect(await run(admin, fakePluggy(), e)).toBe("processed")
    expect(rpc).toHaveBeenCalledWith("discard_pluggy_transactions", {
      p_pluggy_account_id: "pa-1",
      p_ids: ["t-1"],
    })
  })

  it("não grava nada sem conta de destino ou de item desconhecido", async () => {
    const pluggy = fakePluggy([tx({})])
    const noTarget = fakeAdmin({ pluggy_account: [{ ...LINK, account_id: null }] })
    expect(await run(noTarget.admin, pluggy, event({}))).toBe("unlinked")
    const unknown = fakeAdmin({})
    expect(await run(unknown.admin, pluggy, event({}))).toBe("unlinked")
    expect(noTarget.rpc).not.toHaveBeenCalled()
    expect(unknown.rpc).not.toHaveBeenCalled()
    expect(pluggy.fetchAllTransactions).not.toHaveBeenCalled()
  })

  it("ignora eventos que não são de transação", async () => {
    const { admin, rpc } = fakeAdmin({ pluggy_account: [LINK] })
    expect(await run(admin, fakePluggy(), event({ event: "item/error" }))).toBe("ignored")
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe("processEvent", () => {
  it("marca como failed quando o Pluggy falha, para nova tentativa", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { admin, calls } = fakeAdmin({ pluggy_account: [LINK] })
    const pluggy = fakePluggy()
    // O SDK rejeita com o corpo da resposta, não com Error.
    pluggy.fetchAllTransactions.mockRejectedValue({ code: 500, message: "fora do ar" })
    await processEvent(admin, pluggy as unknown as PluggyApi, event({}))
    const update = calls.find((c) => c.table === "pluggy_webhook_event" && c.method === "update")
    expect(update?.args[0]).toMatchObject({ status: "failed", error: "fora do ar" })
  })
})

describe("parseEvent", () => {
  it("exige eventId e event", () => {
    expect(parseEvent('{"eventId":"e","event":"item/updated"}')).toMatchObject({ eventId: "e" })
    expect(parseEvent('{"event":"item/updated"}')).toBeNull()
    expect(parseEvent("null")).toBeNull()
    expect(parseEvent("não é json")).toBeNull()
  })
})
