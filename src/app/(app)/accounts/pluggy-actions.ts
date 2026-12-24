"use server"
import { revalidatePath } from "next/cache"
import { getPluggyClient } from "@/lib/pluggy/client"
import { registerItem } from "@/lib/pluggy/register"
import { LINK_COLUMNS, backfillAccount, errorMessage } from "@/lib/pluggy/staging"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

type ActionResult = { staged?: number; error?: string }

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
    const links = await registerItem(supabase, pluggy, { itemId, userId: user.id, importFrom })
    let staged = 0
    const linked = links.filter((l) => l.account_id != null)
    if (linked.length > 0) {
      const admin = createAdminClient()
      for (const link of linked) {
        staged += (await backfillAccount(admin, pluggy, link)).inserted
      }
    }
    return { staged }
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
