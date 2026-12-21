"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { findRuleIdsWithPattern, saveRuleForPattern } from "@/lib/transactions/save-rule";

export async function createRule(formData: FormData) {
  const supabase = await createClient();
  const { data: client } = await supabase.from("client").select("client_id").single();
  if (!client) return { error: "Não autorizado" };

  const result = await saveRuleForPattern(supabase, {
    clientId: client.client_id,
    pattern: String(formData.get("pattern") ?? ""),
    categoryId: Number(formData.get("category_id")),
    priority: Number(formData.get("priority") ?? 0),
  });
  if (result.error) return { error: result.error };
  revalidatePath("/classification-rules");
}

export async function updateRule(id: number, formData: FormData) {
  const supabase = await createClient();
  const pattern = String(formData.get("pattern") ?? "").trim();
  const categoryId = Number(formData.get("category_id"));
  const priority = Number(formData.get("priority") ?? 0);
  if (!pattern) return { error: "Padrão vazio" };

  const { error } = await supabase
    .from("classification_rule")
    .update({
      pattern,
      category_id: categoryId,
      priority,
      updated_at: new Date().toISOString(),
    })
    .eq("rule_id", id);
  if (error) return { error: error.message };

  // Outras regras com o mesmo padrão seguem a edição; senão a cópia antiga
  // continuava classificando com a categoria anterior.
  const siblings = await findRuleIdsWithPattern(supabase, pattern, id);
  if ("error" in siblings) return { error: siblings.error };
  if (siblings.ids.length > 0) {
    const { error: syncErr } = await supabase
      .from("classification_rule")
      .update({ category_id: categoryId, priority, updated_at: new Date().toISOString() })
      .in("rule_id", siblings.ids);
    if (syncErr) return { error: syncErr.message };
  }
  revalidatePath("/classification-rules");
}

export async function deleteRule(id: number) {
  const supabase = await createClient();
  const { error } = await supabase.from("classification_rule").delete().eq("rule_id", id);
  if (error) return { error: error.message };
  revalidatePath("/classification-rules");
}

export async function deleteRulesBulk(ids: number[]) {
  if (ids.length === 0) return {};
  const supabase = await createClient();
  const { error } = await supabase
    .from("classification_rule")
    .delete()
    .in("rule_id", ids);
  if (error) return { error: error.message };
  revalidatePath("/classification-rules");
}
