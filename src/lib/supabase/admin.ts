import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

// Ignora RLS. Use só onde não há sessão de usuário (webhook) ou depois de
// conferir a posse dos dados, e sempre filtre por client_id.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY precisa estar definida no ambiente.");
  }
  return createClient<Database, "finance">(url, key, {
    db: { schema: "finance" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type AdminClient = ReturnType<typeof createAdminClient>;
