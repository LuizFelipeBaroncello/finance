import type { Investment, InvestmentTransaction } from "pluggy-sdk";
import { externalDateToAppDate } from "@/lib/dates";
import type { AdminClient } from "@/lib/supabase/admin";
import type { TablesInsert } from "@/lib/supabase/types";
import { errorMessage, type PluggyApi } from "./staging";

export type AssetClass = "fixed" | "variable" | "funds";

type InvestmentRow = Omit<TablesInsert<"investment">, "client_id" | "item_id">;

export type InvestmentSync = {
  positions: number;
  /** Posições em outra moeda: somá-las como reais daria um patrimônio errado. */
  foreign: number;
};

const PAGE = 500;
/** Movimentos são uma chamada por posição; mais que isso o Pluggy limita. */
const AT_ONCE = 4;
const BATCH = 500;

const CLASS_OF: Record<Investment["type"], AssetClass> = {
  FIXED_INCOME: "fixed",
  EQUITY: "variable",
  ETF: "variable",
  MUTUAL_FUND: "funds",
  SECURITY: "funds",
  COE: "funds",
  OTHER: "funds",
};

const cents = (value: number) => Math.round(value * 100) / 100;
const optionalCents = (value: number | null | undefined) => (value == null ? null : cents(value));
// O SDK converte datas em Date, mas a mesma resposta pode vir crua do webhook.
const day = (value: Date | string | null | undefined) =>
  value ? externalDateToAppDate(value instanceof Date ? value.toISOString() : value) : null;

/** Quanto foi aplicado: informado pela instituição ou deduzido do ganho. */
function investedOf(inv: Investment): number | null {
  if (inv.amountOriginal != null && inv.amountOriginal > 0) return cents(inv.amountOriginal);
  if (inv.amountProfit != null) return Math.max(0, cents((inv.amount ?? inv.balance) - inv.amountProfit));
  return null;
}

export function mapInvestment(inv: Investment): InvestmentRow {
  return {
    pluggy_investment_id: inv.id,
    name: inv.name.trim() || inv.code || "Investimento",
    type: inv.type,
    subtype: inv.subtype,
    asset_class: CLASS_OF[inv.type] ?? "funds",
    code: inv.code ?? inv.isin,
    issuer: inv.issuer ?? inv.institution?.name ?? null,
    quantity: inv.quantity,
    invested: investedOf(inv),
    balance: cents(inv.balance),
    taxes: optionalCents((inv.taxes ?? 0) + (inv.taxes2 ?? 0)),
    rate: inv.rate,
    rate_type: inv.rateType,
    fixed_annual_rate: inv.fixedAnnualRate,
    last_month_rate: inv.lastMonthRate,
    last_year_rate: inv.lastTwelveMonthsRate,
    purchase_date: day(inv.purchaseDate ?? inv.issueDate),
    due_date: day(inv.dueDate),
    position_date: day(inv.date),
    is_closed: inv.status === "TOTAL_WITHDRAWAL" || inv.balance <= 0,
  };
}

export function mapInvestmentTransaction(
  t: InvestmentTransaction,
  investmentId: number,
): TablesInsert<"investment_transaction"> | null {
  const amount = t.netAmount ?? t.amount;
  if (amount == null) return null;
  return {
    pluggy_transaction_id: t.id,
    investment_id: investmentId,
    date: day(t.tradeDate ?? t.date)!,
    type: t.type ?? "OTHER",
    // O sinal vem do sentido: cada instituição assina o valor de um jeito.
    amount: cents(t.movementType === "DEBIT" ? -Math.abs(amount) : Math.abs(amount)),
    quantity: t.quantity,
    description: t.description,
  };
}

async function fetchAll(pluggy: PluggyApi, itemId: string): Promise<Investment[]> {
  const all: Investment[] = [];
  for (let page = 1; ; page++) {
    const { results, totalPages } = await pluggy.fetchInvestments(itemId, undefined, { page, pageSize: PAGE });
    all.push(...results);
    if (page >= totalPages) return all;
  }
}

/**
 * Traz as posições de um item e os movimentos delas. Pode ser repetida: atualiza
 * o que já existe e mantém as escolhas da pessoa (esconder, substituir).
 */
export async function syncItemInvestments(
  admin: AdminClient,
  pluggy: PluggyApi,
  item: { item_id: string; client_id: number },
): Promise<InvestmentSync> {
  const fetched = await fetchAll(pluggy, item.item_id);
  const inReais = fetched.filter((i) => !i.currencyCode || i.currencyCode === "BRL");
  const result = { positions: inReais.length, foreign: fetched.length - inReais.length };

  if (inReais.length > 0) {
    const { data: saved, error } = await admin
      .from("investment")
      .upsert(
        inReais.map((i) => ({ ...mapInvestment(i), client_id: item.client_id, item_id: item.item_id })),
        { onConflict: "pluggy_investment_id" },
      )
      .select("investment_id, pluggy_investment_id");
    if (error) throw error;

    // O que a instituição deixou de listar foi resgatado. Uma lista vazia não
    // prova nada: pode ser uma conexão que não respondeu por inteiro.
    const { data: open, error: openError } = await admin
      .from("investment")
      .select("investment_id, pluggy_investment_id")
      .eq("item_id", item.item_id)
      .eq("is_closed", false);
    if (openError) throw openError;
    const listed = new Set(inReais.map((i) => i.id));
    const gone = open.filter((o) => !listed.has(o.pluggy_investment_id)).map((o) => o.investment_id);
    if (gone.length > 0) {
      const { error: closeError } = await admin
        .from("investment")
        .update({ is_closed: true })
        .in("investment_id", gone);
      if (closeError) throw closeError;
    }

    await syncTransactions(admin, pluggy, saved);
  }

  const { error } = await admin
    .from("pluggy_item")
    .update({ investments_synced_at: new Date().toISOString() })
    .eq("item_id", item.item_id);
  if (error) throw error;
  return result;
}

async function syncTransactions(
  admin: AdminClient,
  pluggy: PluggyApi,
  positions: { investment_id: number; pluggy_investment_id: string }[],
) {
  const queue = [...positions];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { investment_id, pluggy_investment_id } = next;
      try {
        const list = await pluggy.fetchAllInvestmentTransactions(pluggy_investment_id);
        const rows = list
          .map((t) => mapInvestmentTransaction(t, investment_id))
          .filter((r) => r !== null);
        for (let i = 0; i < rows.length; i += BATCH) {
          const { error } = await admin
            .from("investment_transaction")
            .upsert(rows.slice(i, i + BATCH), { onConflict: "pluggy_transaction_id" });
          if (error) throw error;
        }
      } catch (err) {
        // O valor da posição já está salvo; sem os movimentos a tela ainda serve.
        console.error("[pluggy investimentos]", pluggy_investment_id, errorMessage(err));
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

/**
 * Reautorizar um banco pode criar outro item para as mesmas posições. Passa para
 * as novas o que a pessoa tinha escolhido e apaga o item antigo, senão cada
 * investimento contaria duas vezes.
 */
export async function replaceItems(
  admin: AdminClient,
  opts: { clientId: number; oldItemIds: string[]; itemId: string },
) {
  const old = opts.oldItemIds.filter((id) => id !== opts.itemId);
  if (old.length === 0) return;
  const { data, error } = await admin
    .from("investment")
    .select(
      "investment_id, item_id, type, name, code, is_hidden, replaces_fixed_income_id, replaces_variable_income_id",
    )
    .eq("client_id", opts.clientId)
    .in("item_id", [...old, opts.itemId]);
  if (error) throw error;

  const keyOf = (i: (typeof data)[number]) => `${i.type}|${i.code ?? ""}|${i.name}`;
  const fresh = data.filter((i) => i.item_id === opts.itemId);
  for (const before of data) {
    if (before.item_id === opts.itemId) continue;
    const { is_hidden, replaces_fixed_income_id, replaces_variable_income_id } = before;
    if (!is_hidden && replaces_fixed_income_id === null && replaces_variable_income_id === null) continue;
    const at = fresh.findIndex((i) => keyOf(i) === keyOf(before));
    if (at < 0) continue;
    const [after] = fresh.splice(at, 1);
    const { error: updateError } = await admin
      .from("investment")
      .update({ is_hidden, replaces_fixed_income_id, replaces_variable_income_id })
      .eq("investment_id", after.investment_id);
    if (updateError) throw updateError;
  }

  const { error: deleteError } = await admin
    .from("pluggy_item")
    .delete()
    .eq("client_id", opts.clientId)
    .in("item_id", old);
  if (deleteError) throw deleteError;
}
