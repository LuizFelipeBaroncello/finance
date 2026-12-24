import type { createClient } from "@/lib/supabase/server"
import { normalizeText } from "./rules"

type SupabaseClient = Awaited<ReturnType<typeof createClient>>

/**
 * Cria a regra, ou atualiza a(s) que já existem com o mesmo padrão
 * (ignorando caixa, acento e espaços). Antes cada "+ regra" na importação
 * inseria outra linha, e o banco acumulou padrões repetidos ("uber", "ifood",
 * "savas" com duas categorias diferentes); editar só uma delas não mudava a
 * classificação, porque a outra podia ser avaliada primeiro.
 */
export async function saveRuleForPattern(
  supabase: SupabaseClient,
  input: { pattern: string; categoryId: number; clientId: number; priority?: number },
): Promise<{ error?: string; updated?: number }> {
  const pattern = input.pattern.trim()
  if (!pattern) return { error: "Padrão vazio" }

  const sameIds = await findRuleIdsWithPattern(supabase, pattern)
  if ("error" in sameIds) return { error: sameIds.error }

  if (sameIds.ids.length > 0) {
    const patch: { category_id: number; updated_at: string; priority?: number } = {
      category_id: input.categoryId,
      updated_at: new Date().toISOString(),
    }
    if (input.priority != null) patch.priority = input.priority
    const { error } = await supabase
      .from("classification_rule")
      .update(patch)
      .in("rule_id", sameIds.ids)
    if (error) return { error: error.message }
    return { updated: sameIds.ids.length }
  }

  const { error } = await supabase.from("classification_rule").insert({
    pattern,
    category_id: input.categoryId,
    client_id: input.clientId,
    priority: input.priority ?? 0,
  })
  if (error) return { error: error.message }
  return { updated: 0 }
}

/** Ids das regras cujo padrão normalizado é igual ao informado. */
export async function findRuleIdsWithPattern(
  supabase: SupabaseClient,
  pattern: string,
  excludeRuleId?: number,
): Promise<{ ids: number[] } | { error: string }> {
  const { data, error } = await supabase.from("classification_rule").select("rule_id, pattern")
  if (error) return { error: error.message }
  const target = normalizeText(pattern)
  const ids = (data ?? [])
    .filter((r) => r.rule_id !== excludeRuleId && normalizeText(r.pattern ?? "") === target)
    .map((r) => r.rule_id)
  return { ids }
}
