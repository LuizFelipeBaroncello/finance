import { createClient } from "@/lib/supabase/client";

/** Cliente do navegador: a RLS do Supabase filtra tudo pelo usuário logado. */
export const db = () => createClient();

type DbError = { message: string; code?: string };
type Result<T> = { data: T; error: DbError | null };

/** Tabela ou coluna que o banco não conhece: falta aplicar uma migração. */
const isMissing = (error: DbError) => ["PGRST204", "PGRST205", "42P01", "42703"].includes(error.code ?? "");

function toError(error: DbError) {
  return new Error(
    isMissing(error)
      ? "O banco ainda não tem o que esta tela usa. Falta aplicar as migrações de docs/migrations."
      : error.message,
  );
}

export async function must<T>(query: PromiseLike<Result<T>>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) throw toError(error);
  return data as NonNullable<T>;
}

/** Como `must`, para o que é extra na tela: sem a tabela, segue com a lista vazia. */
export async function optional<T>(query: PromiseLike<Result<T[] | null>>): Promise<T[]> {
  const { data, error } = await query;
  if (error && !isMissing(error)) throw toError(error);
  return data ?? [];
}

const PAGE = 1000;

/** O PostgREST devolve no máximo 1000 linhas por vez; junta todas as páginas. */
export async function every<T>(
  page: (from: number, to: number) => PromiseLike<Result<T[] | null>>,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = await must(page(from, from + PAGE - 1));
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}

/** Como `must`, para `.maybeSingle()`: ausência de linha é um resultado válido. */
export async function maybe<T>(query: PromiseLike<Result<T>>): Promise<T> {
  const { data, error } = await query;
  if (error) throw toError(error);
  return data;
}

export async function ok(query: PromiseLike<{ error: DbError | null }>) {
  const { error } = await query;
  if (error) throw toError(error);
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
