import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getPluggyClient } from "@/lib/pluggy/client";
import { dateWindow } from "@/lib/pluggy/map";
import { registerItem } from "@/lib/pluggy/register";
import { backfillAccount, errorMessage } from "@/lib/pluggy/staging";

const ALLOWED_DAYS = new Set([1, 2, 3, 5, 8, 13, 21, 30]);

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  let body: { itemId?: string; accountId?: number; days?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 });
  }
  const { itemId, accountId } = body;
  const days = body.days ?? 30;
  if (!itemId || typeof accountId !== "number" || !ALLOWED_DAYS.has(days)) {
    return NextResponse.json(
      { error: "Parâmetros inválidos: itemId (string), accountId (number), days (1, 2, 3, 5, 8, 13, 21 ou 30)" },
      { status: 400 },
    );
  }

  // A gravação em staging usa a service_role, então a posse da conta é conferida aqui.
  const { data: account } = await supabase
    .from("account")
    .select("account_id")
    .eq("account_id", accountId)
    .maybeSingle();
  if (!account) {
    return NextResponse.json({ error: "Conta de destino não encontrada" }, { status: 404 });
  }

  let inserted = 0;
  try {
    const admin = createAdminClient();
    const pluggy = getPluggyClient();
    const { links } = await registerItem(supabase, pluggy, {
      itemId,
      userId: user.id,
      importFrom: dateWindow(days).from,
      defaultAccountId: accountId,
    });
    for (const link of links) {
      const result = await backfillAccount(admin, pluggy, link);
      inserted += result.inserted;
    }
  } catch (err) {
    console.error("[pluggy sync]", errorMessage(err));
    return NextResponse.json({ inserted, error: errorMessage(err) }, { status: 500 });
  }

  revalidatePath("/transactions");
  revalidatePath("/transactions/review");
  return NextResponse.json({ inserted });
}
