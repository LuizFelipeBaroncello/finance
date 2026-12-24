import { createClient } from "@/lib/supabase/client";

/** Cliente do navegador: a RLS do Supabase filtra tudo pelo usuário logado. */
export const db = () => createClient();

type Result<T> = { data: T; error: { message: string } | null };

export async function must<T>(query: PromiseLike<Result<T>>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

/** Como `must`, para `.maybeSingle()`: ausência de linha é um resultado válido. */
export async function maybe<T>(query: PromiseLike<Result<T>>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

export async function ok(query: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await query;
  if (error) throw new Error(error.message);
}

/** Executa em paralelo com limite, para lotes grandes não abrirem dezenas de conexões. */
export async function pool<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await run(items[i]);
      }
    }),
  );
  return results;
}
