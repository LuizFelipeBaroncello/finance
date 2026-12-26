"use server"
import { revalidatePath } from "next/cache"
import { getPluggyClient } from "@/lib/pluggy/client"
import { replaceItems, syncItemInvestments } from "@/lib/pluggy/investments"
import { registerItem } from "@/lib/pluggy/register"
import { LINK_COLUMNS, backfillAccount, errorMessage } from "@/lib/pluggy/staging"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

type ActionResult = { staged?: number; positions?: number; error?: string }

function revalidateStaging() {
  revalidatePath("/accounts")
  revalidatePath("/transactions")
  revalidatePath("/transactions/review")
}

export async function addPluggyItem(itemId: string, importFrom: string): Promise<ActionResult> {
  if (!UUID.test(itemId)) return { error: "Item ID inválido." }
  if (!ISO_DATE.test(importFrom)) return { error: "Data inicial inválida." }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: "Não autorizado" }

  try {
    const pluggy = getPluggyClient()
    const admin = createAdminClient()
    const { clientId, links, replacedItemIds } = await registerItem(supabase, pluggy, {
      itemId,
      userId: user.id,
      importFrom,
    })
    let staged = 0
    for (const link of links.filter((l) => l.account_id != null)) {
      staged += (await backfillAccount(admin, pluggy, link)).inserted
    }
    const { positions } = await syncItemInvestments(admin, pluggy, { item_id: itemId, client_id: clientId })
    await replaceItems(admin, { clientId, oldItemIds: replacedItemIds, itemId })
    return { staged, positions }
  } catch (err) {
    return { error: errorMessage(err) }
  } finally {
    revalidateStaging()
  }
}

/** Define a conta de destino e busca as transações. `null` para de importar. */
export async function linkPluggyAccount(
  pluggyAccountId: string,
  accountId: number | null,
): Promise<ActionResult> {
  const supabase = await createClient()
  // A RLS garante que o vínculo e a conta de destino são do usuário logado.
  const { data: link, error } = await supabase
    .from("pluggy_account")
    .update({ account_id: accountId })
    .eq("pluggy_account_id", pluggyAccountId)
    .select(LINK_COLUMNS)
    .maybeSingle()
  if (error) return { error: error.message }
  if (!link) return { error: "Conta do Pluggy não encontrada." }

  try {
    if (accountId == null) return {}
    const { inserted } = await backfillAccount(createAdminClient(), getPluggyClient(), link)
    return { staged: inserted }
  } catch (err) {
    return { error: errorMessage(err) }
  } finally {
    revalidateStaging()
  }
}

/** Busca agora as posições de todos os bancos e corretoras conectados. */
export async function syncInvestments(): Promise<{ positions?: number; foreign?: number; error?: string }> {
  const supabase = await createClient()
  // A RLS só devolve os itens do usuário logado; sem sessão, nenhum.
  const { data: items, error } = await supabase.from("pluggy_item").select("item_id, client_id")
  if (error) return { error: error.message }
  if (items.length === 0) return { error: "Nenhum banco ou corretora conectado." }

  try {
    const admin = createAdminClient()
    const pluggy = getPluggyClient()
    const results = await Promise.all(items.map((item) => syncItemInvestments(admin, pluggy, item)))
    return {
      positions: results.reduce((s, r) => s + r.positions, 0),
      foreign: results.reduce((s, r) => s + r.foreign, 0),
    }
  } catch (err) {
    return { error: errorMessage(err) }
  }
}
