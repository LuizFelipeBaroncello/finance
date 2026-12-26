import type { AdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { syncItemInvestments } from "./investments";
import {
  LINK_COLUMNS,
  errorMessage,
  stageTransactions,
  type PluggyAccountLink,
  type PluggyApi,
} from "./staging";

export type PluggyEvent = {
  eventId: string;
  event: string;
  itemId?: string;
  accountId?: string;
  transactionIds?: string[];
  transactionsCreatedAtFrom?: string;
};

export type EventStatus = "processed" | "ignored" | "unlinked";

const RETRY_AFTER_MS = 10 * 60 * 1000;
const RETRY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_BATCH = 20;

export function parseEvent(raw: string): PluggyEvent | null {
  try {
    const body = JSON.parse(raw);
    if (typeof body?.eventId !== "string" || typeof body?.event !== "string") return null;
    return body;
  } catch {
    return null;
  }
}

async function findLink(
  admin: AdminClient,
  pluggy: PluggyApi,
  accountId: string,
  itemId: string,
): Promise<PluggyAccountLink | null> {
  const { data: link, error } = await admin
    .from("pluggy_account")
    .select(LINK_COLUMNS)
    .eq("pluggy_account_id", accountId)
    .maybeSingle();
  if (error) throw error;
  if (link) return link;

  // Conta nova (ex.: cartão recém-emitido) num item já conhecido: registra sem
  // destino, para aparecer em /accounts esperando o vínculo.
  const { data: siblings, error: siblingError } = await admin
    .from("pluggy_account")
    .select("client_id, import_from")
    .eq("item_id", itemId)
    .limit(1);
  if (siblingError) throw siblingError;
  const sibling = siblings?.[0];
  if (!sibling) return null;

  const account = await pluggy.fetchAccount(accountId);
  const { error: insertError } = await admin.from("pluggy_account").upsert(
    {
      pluggy_account_id: accountId,
      item_id: itemId,
      client_id: sibling.client_id,
      name: account.name,
      type: account.type,
      number: account.number,
      import_from: sibling.import_from,
    },
    { onConflict: "pluggy_account_id", ignoreDuplicates: true },
  );
  if (insertError) throw insertError;
  return null;
}

/** O item foi (re)sincronizado no banco: atualiza os investimentos dele. */
async function syncInvestments(admin: AdminClient, pluggy: PluggyApi, itemId: string): Promise<EventStatus> {
  const { data: item, error } = await admin
    .from("pluggy_item")
    .select("item_id, client_id")
    .eq("item_id", itemId)
    .maybeSingle();
  if (error) throw error;
  if (!item) return "unlinked";
  await syncItemInvestments(admin, pluggy, item);
  return "processed";
}

export async function handleEvent(
  admin: AdminClient,
  pluggy: PluggyApi,
  event: PluggyEvent,
): Promise<EventStatus> {
  if ((event.event === "item/created" || event.event === "item/updated") && event.itemId) {
    return syncInvestments(admin, pluggy, event.itemId);
  }
  if (!event.event.startsWith("transactions/") || !event.accountId || !event.itemId) {
    return "ignored";
  }

  const link = await findLink(admin, pluggy, event.accountId, event.itemId);
  // Sem destino não há onde gravar. Ao vincular, o backfill busca o que faltou.
  if (!link || link.account_id == null) return "unlinked";

  switch (event.event) {
    case "transactions/created": {
      const transactions = await pluggy.fetchAllTransactions(
        link.pluggy_account_id,
        event.transactionsCreatedAtFrom
          ? { createdAtFrom: event.transactionsCreatedAtFrom }
          : { dateFrom: link.import_from },
      );
      await stageTransactions(admin, link, transactions);
      return "processed";
    }
    case "transactions/updated": {
      if (!event.transactionIds?.length) return "ignored";
      // `ids` existe em GET /v2/transactions, mas falta no tipo do SDK.
      const filter: { ids: string[] } = { ids: event.transactionIds };
      const transactions = await pluggy.fetchAllTransactions(link.pluggy_account_id, filter as object);
      await stageTransactions(admin, link, transactions);
      return "processed";
    }
    case "transactions/deleted": {
      if (!event.transactionIds?.length) return "ignored";
      const { error } = await admin.rpc("discard_pluggy_transactions", {
        p_pluggy_account_id: link.pluggy_account_id,
        p_ids: event.transactionIds,
      });
      if (error) throw error;
      return "processed";
    }
    default:
      return "ignored";
  }
}

/** Grava o evento antes de responder ao Pluggy. Retorna false se ele já tinha chegado. */
export async function recordEvent(admin: AdminClient, event: PluggyEvent): Promise<boolean> {
  const { data, error } = await admin
    .from("pluggy_webhook_event")
    .upsert(
      { event_id: event.eventId, event: event.event, payload: event as unknown as Json },
      { onConflict: "event_id", ignoreDuplicates: true },
    )
    .select("event_id");
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function processEvent(
  admin: AdminClient,
  pluggy: PluggyApi,
  event: PluggyEvent,
): Promise<void> {
  let status: EventStatus | "failed";
  let message: string | null = null;
  try {
    status = await handleEvent(admin, pluggy, event);
  } catch (err) {
    status = "failed";
    message = errorMessage(err);
    console.error("[pluggy webhook]", event.event, event.eventId, message);
  }
  const { error } = await admin
    .from("pluggy_webhook_event")
    .update({ status, error: message, last_attempt_at: new Date().toISOString() })
    .eq("event_id", event.eventId);
  if (error) console.error("[pluggy webhook] status", event.eventId, error.message);
}

/**
 * O Pluggy já recebeu 200, então não reenvia o que falhou depois disso. Cada
 * webhook novo aproveita para tentar de novo o que ficou para trás.
 */
export async function retryPendingEvents(admin: AdminClient, pluggy: PluggyApi): Promise<void> {
  const now = Date.now();
  const staleBefore = new Date(now - RETRY_AFTER_MS).toISOString();
  const { data, error } = await admin
    .from("pluggy_webhook_event")
    .select("payload")
    .in("status", ["received", "failed"])
    .gte("received_at", new Date(now - RETRY_WINDOW_MS).toISOString())
    .lt("received_at", staleBefore)
    .or(`last_attempt_at.is.null,last_attempt_at.lt.${staleBefore}`)
    .order("received_at", { ascending: true })
    .limit(RETRY_BATCH);
  if (error) {
    console.error("[pluggy webhook] retry", error.message);
    return;
  }
  for (const row of data ?? []) {
    await processEvent(admin, pluggy, row.payload as unknown as PluggyEvent);
  }
}
