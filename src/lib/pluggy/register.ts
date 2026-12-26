import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { LINK_COLUMNS, type PluggyAccountLink, type PluggyApi } from "./staging";

type SessionClient = SupabaseClient<Database, "finance">;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * O widget do app grava o id do usuário em `clientUserId`. Já o Meu Pluggy grava
 * o e-mail da conta de lá, que pode não ser o do login daqui: nesse caso não dá
 * para comparar, e quem prova o acesso é o próprio Item ID.
 */
export function belongsToAnotherUser(
  clientUserId: string | null | undefined,
  userId: string,
): boolean {
  if (!clientUserId || !UUID.test(clientUserId)) return false;
  return clientUserId.toLowerCase() !== userId.toLowerCase();
}

export type RegisteredItem = {
  clientId: number;
  links: PluggyAccountLink[];
  /** Itens antigos do mesmo banco, trocados por este. */
  replacedItemIds: string[];
};

/**
 * Registra um item do Pluggy e as contas dele para o usuário logado (via RLS) e
 * devolve os vínculos. Um vínculo existente mantém a conta de destino dele. Uma
 * corretora pode não ter conta nenhuma, só investimentos.
 */
export async function registerItem(
  supabase: SessionClient,
  pluggy: PluggyApi,
  opts: {
    itemId: string;
    userId: string;
    importFrom: string;
    /** Destino das contas que ainda não têm um. */
    defaultAccountId?: number;
  },
): Promise<RegisteredItem> {
  const item = await pluggy.fetchItem(opts.itemId);
  if (belongsToAnotherUser(item.clientUserId, opts.userId)) {
    throw new Error("Este item do Pluggy pertence a outro usuário.");
  }

  const { data: client, error: clientError } = await supabase
    .from("client")
    .select("client_id")
    .single();
  if (clientError) throw clientError;

  const { results: accounts } = await pluggy.fetchAccounts(opts.itemId);
  if (accounts.length === 0) {
    const { total } = await pluggy.fetchInvestments(opts.itemId, undefined, { pageSize: 1 });
    if (total === 0) throw new Error("Nenhuma conta ou investimento neste item do Pluggy.");
  }

  const { error: itemError } = await supabase
    .from("pluggy_item")
    .upsert(
      { item_id: opts.itemId, client_id: client.client_id, name: item.connector?.name ?? null },
      { onConflict: "item_id", ignoreDuplicates: true },
    );
  if (itemError) throw itemError;
  // A RLS esconde o item que já é de outra pessoa.
  const { data: owned, error: ownedError } = await supabase
    .from("pluggy_item")
    .select("item_id")
    .eq("item_id", opts.itemId)
    .maybeSingle();
  if (ownedError) throw ownedError;
  if (!owned) throw new Error("Este item do Pluggy já está vinculado a outro usuário.");
  if (accounts.length === 0) return { clientId: client.client_id, links: [], replacedItemIds: [] };

  const { data: known, error: knownError } = await supabase
    .from("pluggy_account")
    .select("pluggy_account_id, item_id, account_id, type, number, name");
  if (knownError) throw knownError;

  // Reautorizar no Meu Pluggy pode gerar outro itemId para a mesma conta. O
  // vínculo antigo sai, senão as duas entregariam as mesmas transações.
  const replacedBy = (a: (typeof accounts)[number]) =>
    known.filter(
      (k) =>
        k.item_id !== opts.itemId &&
        a.number &&
        k.number === a.number &&
        k.type === a.type &&
        k.name === a.name,
    );

  const { error: insertError } = await supabase.from("pluggy_account").upsert(
    accounts.map((a) => ({
      pluggy_account_id: a.id,
      item_id: opts.itemId,
      client_id: client.client_id,
      account_id:
        opts.defaultAccountId ??
        replacedBy(a).find((k) => k.account_id != null)?.account_id ??
        null,
      name: a.name,
      type: a.type,
      number: a.number,
      import_from: opts.importFrom,
    })),
    { onConflict: "pluggy_account_id", ignoreDuplicates: true },
  );
  if (insertError) throw insertError;

  const replaced = accounts.flatMap(replacedBy);
  const replacedIds = replaced.map((k) => k.pluggy_account_id);
  if (replacedIds.length > 0) {
    const { error } = await supabase
      .from("pluggy_account")
      .delete()
      .in("pluggy_account_id", replacedIds);
    if (error) throw error;
  }

  if (opts.defaultAccountId != null) {
    const { error } = await supabase
      .from("pluggy_account")
      .update({ account_id: opts.defaultAccountId })
      .eq("item_id", opts.itemId)
      .is("account_id", null);
    if (error) throw error;
  }

  const { data: links, error } = await supabase
    .from("pluggy_account")
    .update({ import_from: opts.importFrom })
    .eq("item_id", opts.itemId)
    .select(LINK_COLUMNS);
  if (error) throw error;
  if (links.length === 0) {
    throw new Error("Este item do Pluggy já está vinculado a outro usuário.");
  }
  // Só some o item que ficou sem nenhuma conta.
  const kept = new Set(known.filter((k) => !replacedIds.includes(k.pluggy_account_id)).map((k) => k.item_id));
  const replacedItemIds = [...new Set(replaced.map((k) => k.item_id))].filter((id) => !kept.has(id));
  return { clientId: client.client_id, links, replacedItemIds };
}
