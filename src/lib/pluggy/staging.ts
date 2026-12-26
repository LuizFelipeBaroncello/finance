import type { PluggyClient, Transaction } from "pluggy-sdk";
import type { AdminClient } from "@/lib/supabase/admin";
import type { Tables } from "@/lib/supabase/types";
import { classifyRowsWith } from "@/lib/transactions/classifier";
import { isCardBillPayment } from "@/lib/transactions/rules";
import type { BankSource } from "@/lib/transactions/types";
import { mapPluggyTransaction } from "./map";

export type PluggyAccountLink = Pick<
  Tables<"pluggy_account">,
  "pluggy_account_id" | "item_id" | "client_id" | "account_id" | "type" | "import_from"
>;

export const LINK_COLUMNS =
  "pluggy_account_id, item_id, client_id, account_id, type, import_from" as const;

export type StageResult = { inserted: number; updated: number };

export type PluggyApi = Pick<
  PluggyClient,
  | "fetchItem"
  | "fetchAccounts"
  | "fetchAccount"
  | "fetchAllTransactions"
  | "fetchInvestments"
  | "fetchAllInvestmentTransactions"
>;

// O SDK rejeita com o corpo da resposta (objeto comum), não com Error.
export function errorMessage(err: unknown): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    return String(err.message);
  }
  return String(err);
}

function toRow(tx: Transaction, isCreditCard: boolean) {
  const mapped = mapPluggyTransaction(
    {
      description: tx.description,
      // Compra internacional: `amount` vem na moeda original.
      amount: tx.amountInAccountCurrency ?? tx.amount,
      type: tx.type === "CREDIT" ? "CREDIT" : "DEBIT",
      date: tx.date instanceof Date ? tx.date.toISOString() : String(tx.date),
    },
    isCreditCard,
  );
  return { id: tx.id, ...mapped };
}

/** Classifica e grava em staging (transação provisória). Pode ser repetida sem duplicar. */
export async function stageTransactions(
  admin: AdminClient,
  link: PluggyAccountLink,
  transactions: Transaction[],
): Promise<StageResult> {
  if (link.account_id == null) {
    throw new Error("Conta do Pluggy sem conta de destino.");
  }

  const isCreditCard = link.type === "CREDIT";
  const rows = transactions
    .map((tx) => toRow(tx, isCreditCard))
    .filter((r) => r.date >= link.import_from)
    // Mesmo filtro do CSV do cartão: o pagamento da fatura não é gasto.
    .filter((r) => !(isCreditCard && isCardBillPayment(r.description)));

  const [rules, accounts] = await Promise.all([
    admin
      .from("classification_rule")
      .select("rule_id, pattern, category_id, priority")
      .eq("client_id", link.client_id)
      .order("priority", { ascending: false }),
    admin
      .from("account")
      .select("account_id, transfer_keywords")
      .eq("client_id", link.client_id),
  ]);
  const loadError = rules.error ?? accounts.error;
  if (loadError) throw loadError;

  // Só escolhe entre as regras de cartão e as de conta; não é o banco de origem.
  const source: BankSource = isCreditCard ? "nubank_credit" : "nubank_debit";
  const classified = classifyRowsWith(rows, source, link.account_id, {
    rules: rules.data ?? [],
    accounts: accounts.data ?? [],
  });

  const { data, error } = await admin.rpc("stage_pluggy_transactions", {
    p_pluggy_account_id: link.pluggy_account_id,
    p_rows: classified.map((r) => ({
      id: r.id,
      date: r.date,
      description: r.description,
      // Valor sempre positivo; o tipo (debit/credit/transfer) carrega o sentido.
      amount: Number(r.amount.toFixed(2)),
      type: r.suggestedType,
      category_id: r.suggestedCategoryId,
    })),
  });
  if (error) throw error;
  return data?.[0] ?? { inserted: 0, updated: 0 };
}

/** Busca tudo desde `import_from`. Usado ao vincular a conta e no botão de sincronizar. */
export async function backfillAccount(
  admin: AdminClient,
  pluggy: PluggyApi,
  link: PluggyAccountLink,
): Promise<StageResult> {
  const transactions = await pluggy.fetchAllTransactions(link.pluggy_account_id, {
    dateFrom: link.import_from,
  });
  return stageTransactions(admin, link, transactions);
}
