"use client";

import { useMemo } from "react";
import {
  queryOptions,
  useQueries,
  useQuery,
  type QueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { todayInAppTz } from "@/lib/dates";
import { classifyExistingRowsWith } from "@/lib/transactions/classify-existing";
import type { ProvisionalRow } from "@/lib/transactions/types";
import type { FreeSpendingPlan, PlannedExpense } from "../_lib/free-spending";
import { computeFreeSpending, HISTORY_DAYS } from "../_lib/free-spending";
import type { PeriodGoal } from "../_lib/goals";
import { addDays, type Range } from "../_lib/periods";
import { duplicateWindow, flagDuplicates } from "../_lib/review";
import type { Account, Category, Kind, Macro, Rule, Tx } from "../_lib/types";
import { db, maybe, must } from "./db";

const PAGE = 1000;
const LONG = 10 * 60_000;

export const keys = {
  profile: ["profile"] as const,
  accounts: ["accounts"] as const,
  institutions: ["institutions"] as const,
  categories: ["categories"] as const,
  macros: ["macros"] as const,
  rules: ["rules"] as const,
  tx: ["tx"] as const,
  txYear: (year: number) => ["tx", year] as const,
  provisionalCount: ["provisional", "count"] as const,
  provisional: ["provisional"] as const,
  provisionalRows: ["provisional", "rows"] as const,
  plan: ["plan"] as const,
  goals: ["goals"] as const,
  periodGoals: ["period-goals"] as const,
  assets: ["assets"] as const,
  pluggy: ["pluggy"] as const,
};

/* ── Perfil ─────────────────────────────────────────────────────────────── */

export const profileQuery = queryOptions({
  queryKey: keys.profile,
  staleTime: Infinity,
  queryFn: async () => {
    const supabase = db();
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) throw new Error("Sessão expirada. Entre de novo.");
    const name: string = user.user_metadata?.full_name ?? user.email?.split("@")[0] ?? "Usuário";

    const existing = await maybe(supabase.from("client").select("client_id").maybeSingle());
    // Mesmo comportamento do layout antigo: cria o cadastro no primeiro acesso.
    const client =
      existing ??
      (await must(
        supabase
          .from("client")
          .insert({ client_name: name, email: user.email!, auth_user_id: user.id })
          .select("client_id")
          .single(),
      ));
    return { clientId: client.client_id, name, email: user.email ?? "" };
  },
});

export async function clientId(qc: QueryClient) {
  return (await qc.ensureQueryData(profileQuery)).clientId;
}

export const useProfile = () => useQuery(profileQuery);

/* ── Cadastros ──────────────────────────────────────────────────────────── */

export const accountsQuery = queryOptions({
  queryKey: keys.accounts,
  staleTime: LONG,
  queryFn: async (): Promise<Account[]> => {
    const rows = await must(
      db()
        .from("account")
        .select("account_id, account_name, description, institution_id, transfer_keywords")
        .order("account_name"),
    );
    return rows.map((a) => ({
      id: a.account_id,
      name: a.account_name,
      description: a.description ?? "",
      institutionId: a.institution_id,
      transferKeywords: a.transfer_keywords ?? [],
    }));
  },
});

export const categoriesQuery = queryOptions({
  queryKey: keys.categories,
  staleTime: LONG,
  queryFn: async (): Promise<Category[]> => {
    const rows = await must(
      db()
        .from("category")
        .select("category_id, category_name, type, macro_category_id, parent_category_id")
        .order("category_name"),
    );
    return rows.map((c) => ({
      id: c.category_id,
      name: c.category_name,
      type: c.type,
      macroId: c.macro_category_id,
      parentId: c.parent_category_id,
    }));
  },
});

export const macrosQuery = queryOptions({
  queryKey: keys.macros,
  staleTime: LONG,
  queryFn: async (): Promise<Macro[]> => {
    const rows = await must(
      db().from("macro_category").select("macro_category_id, name").order("display_order"),
    );
    return rows.map((m) => ({ id: m.macro_category_id, name: m.name }));
  },
});

export const rulesQuery = queryOptions({
  queryKey: keys.rules,
  staleTime: LONG,
  queryFn: async (): Promise<Rule[]> =>
    must(
      db()
        .from("classification_rule")
        .select("rule_id, pattern, category_id, priority")
        .order("priority", { ascending: false })
        .order("pattern"),
    ),
});

export const institutionsQuery = queryOptions({
  queryKey: keys.institutions,
  staleTime: LONG,
  queryFn: () =>
    must(db().from("institution").select("institution_id, name, type, notes").order("name")),
});

export const pluggyQuery = queryOptions({
  queryKey: keys.pluggy,
  queryFn: () =>
    must(
      db()
        .from("pluggy_account")
        .select("pluggy_account_id, account_id, name, type, number, last_synced_at")
        .order("name"),
    ),
});

export const useAccounts = () => useQuery(accountsQuery);
export const useCategories = () => useQuery(categoriesQuery);
export const useMacros = () => useQuery(macrosQuery);
export const useRules = () => useQuery(rulesQuery);
export const useInstitutions = () => useQuery(institutionsQuery);

/** Índices prontos para as telas mostrarem nome e cor sem refazer buscas. */
export function useLookups() {
  const accounts = useAccounts();
  const categories = useCategories();
  const macros = useMacros();
  return useMemo(() => {
    const category = new Map((categories.data ?? []).map((c) => [c.id, c]));
    const account = new Map((accounts.data ?? []).map((a) => [a.id, a]));
    const macroList = macros.data ?? [];
    const macroIndex = new Map(macroList.map((m, i) => [m.id, i]));
    return {
      queries: [accounts, categories, macros] as UseQueryResult<unknown>[],
      accounts: accounts.data ?? [],
      categories: categories.data ?? [],
      macros: macroList,
      category,
      account,
      macroIndex,
      macroOf: (categoryId: number) => category.get(categoryId)?.macroId ?? null,
    };
  }, [accounts, categories, macros]);
}

/* ── Transações ─────────────────────────────────────────────────────────── */

type RawTx = {
  trans_id: number;
  account_id: number;
  date: string;
  description: string;
  amount: number;
  type: Kind;
  re_category_transaction: { category_id: number }[] | null;
};

const TX_COLUMNS =
  "trans_id, account_id, date, description, amount, type, re_category_transaction(category_id)";

export function toTx(r: RawTx): Tx {
  const signed = Number(r.amount);
  return {
    id: r.trans_id,
    accountId: r.account_id,
    date: r.date.slice(0, 10),
    description: r.description,
    amount: Math.abs(signed),
    signed,
    type: r.type,
    categoryIds: (r.re_category_transaction ?? []).map((c) => c.category_id),
  };
}

export function compareTx(a: Tx, b: Tx) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return b.id - a.id;
}

/**
 * Cada ano é uma entrada de cache. Trocar de mês, filtro ou tela recalcula em
 * memória; a rede só entra quando um ano ainda não foi visto.
 */
export const txYearQuery = (year: number) =>
  queryOptions({
    queryKey: keys.txYear(year),
    staleTime: year === Number(todayInAppTz().slice(0, 4)) ? 60_000 : LONG,
    queryFn: async (): Promise<Tx[]> => {
      const page = (index: number, withCount: boolean) =>
        db()
          .from("transaction")
          .select(TX_COLUMNS, withCount ? { count: "exact" } : undefined)
          .eq("is_provisional", false)
          .gte("date", `${year}-01-01`)
          .lt("date", `${year + 1}-01-01`)
          .order("trans_id", { ascending: false })
          .range(index * PAGE, (index + 1) * PAGE - 1);

      // O PostgREST devolve no máximo 1000 linhas: a 1ª página traz o total e o
      // resto vem em paralelo.
      const first = await page(0, true);
      if (first.error) throw new Error(first.error.message);
      const pages = Math.ceil((first.count ?? 0) / PAGE);
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, pages - 1) }, (_, i) => must(page(i + 1, false))),
      );
      const rows = [...(first.data ?? []), ...rest.flat()] as unknown as RawTx[];
      return rows.map(toTx).sort(compareTx);
    },
  });

type TxResult = {
  txs: Tx[];
  isPending: boolean;
  error: Error | null;
  refetch: () => void;
};

function combineYears(results: UseQueryResult<Tx[]>[]): TxResult {
  return {
    txs: results.flatMap((r) => r.data ?? []),
    isPending: results.some((r) => r.isPending),
    error: results.find((r) => r.error)?.error ?? null,
    refetch: () => results.forEach((r) => void r.refetch()),
  };
}

/** Transações confirmadas do intervalo, da mais nova para a mais antiga. */
export function useTransactions({ from, to }: Range): TxResult {
  const first = Number(from.slice(0, 4));
  const last = Number(to.slice(0, 4));
  const years: number[] = [];
  for (let y = last; y >= first; y--) years.push(y);
  const all = useQueries({ queries: years.map(txYearQuery), combine: combineYears });
  return useMemo(
    () => ({ ...all, txs: all.txs.filter((t) => t.date >= from && t.date <= to) }),
    [all, from, to],
  );
}

/** Primeira transação registrada; limita até onde os períodos podem voltar. */
export const firstDateQuery = queryOptions({
  queryKey: ["tx-first-date"],
  staleTime: LONG,
  queryFn: async () => {
    const rows = await must(
      db()
        .from("transaction")
        .select("date")
        .eq("is_provisional", false)
        .order("date", { ascending: true })
        .limit(1),
    );
    return rows[0]?.date.slice(0, 10) ?? null;
  },
});

/* ── Revisão ────────────────────────────────────────────────────────────── */

export const provisionalCountQuery = queryOptions({
  queryKey: keys.provisionalCount,
  queryFn: async () => {
    const { count, error } = await db()
      .from("transaction")
      .select("trans_id", { count: "exact", head: true })
      .eq("is_provisional", true);
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
});

export const useProvisionalCount = () => useQuery(provisionalCountQuery);

export async function fetchProvisional(qc: QueryClient): Promise<ProvisionalRow[]> {
  const supabase = db();
  const [raw, rules, accounts] = await Promise.all([
    must(
      supabase
        .from("transaction")
        .select("trans_id, account_id, date, description, amount, type")
        .eq("is_provisional", true)
        .order("date", { ascending: false }),
    ),
    qc.ensureQueryData(rulesQuery),
    qc.ensureQueryData(accountsQuery),
  ]);
  if (raw.length === 0) return [];

  const classified = classifyExistingRowsWith(
    raw.map((r) => ({
      transId: r.trans_id,
      accountId: r.account_id,
      date: r.date.slice(0, 10),
      description: r.description,
      amount: Math.abs(Number(r.amount)),
      rawAmount: Number(r.amount),
      existingType: r.type,
    })),
    {
      rules,
      accounts: accounts.map((a) => ({
        account_id: a.id,
        transfer_keywords: a.transferKeywords,
      })),
    },
  );

  const { from, to } = duplicateWindow(classified);
  const confirmed = await must(
    supabase
      .from("transaction")
      .select("account_id, date, description, amount")
      .in("account_id", [...new Set(classified.map((r) => r.accountId))])
      .gte("date", from)
      .lte("date", to)
      .eq("is_provisional", false),
  );
  return flagDuplicates(
    classified,
    confirmed.map((c) => ({
      accountId: c.account_id,
      date: c.date,
      description: c.description,
      amount: Number(c.amount),
    })),
  );
}

/* ── Planejamento ───────────────────────────────────────────────────────── */

export const planQuery = queryOptions({
  queryKey: keys.plan,
  queryFn: async () => {
    const supabase = db();
    const [plan, months, planned] = await Promise.all([
      maybe(supabase.from("free_spending_plan").select("*").maybeSingle()),
      must(supabase.from("free_spending_month").select("month, amount")),
      must(
        supabase
          .from("free_spending_planned")
          .select("free_spending_planned_id, date, description, amount")
          .order("date"),
      ),
    ]);
    return {
      plan: plan
        ? ({
            start_date: plan.start_date,
            monthly_amount: Number(plan.monthly_amount),
            pay_day: plan.pay_day,
            daily_estimate: Number(plan.daily_estimate),
            warning_pct: Number(plan.warning_pct),
            macro_category_ids: (plan.macro_category_ids ?? []).map(Number),
            category_ids: (plan.category_ids ?? []).map(Number),
          } satisfies FreeSpendingPlan)
        : null,
      monthOverrides: Object.fromEntries(
        months.map((m) => [m.month.slice(0, 7), Number(m.amount)]),
      ) as Record<string, number>,
      planned: planned.map((p) => ({ ...p, amount: Number(p.amount) })) as PlannedExpense[],
    };
  },
});

export const usePlan = () => useQuery(planQuery);

/** Junta plano, gastos e categorias; `data` é null quando ainda não há plano. */
export function useFreeSpending() {
  const today = todayInAppTz();
  const plan = usePlan();
  const lookups = useLookups();
  const history = addDays(today, -HISTORY_DAYS);
  const start = plan.data?.plan?.start_date;
  const txs = useTransactions({ from: start && start < history ? start : history, to: today });

  const isPending = plan.isPending || txs.isPending || lookups.queries.some((q) => q.isPending);
  const error = plan.error ?? txs.error ?? lookups.queries.find((q) => q.error)?.error ?? null;

  const data = useMemo(() => {
    if (isPending || error || !plan.data?.plan) return null;
    return computeFreeSpending({
      plan: plan.data.plan,
      monthOverrides: plan.data.monthOverrides,
      planned: plan.data.planned,
      txs: txs.txs,
      categories: lookups.categories,
      today,
    });
  }, [isPending, error, plan.data, txs.txs, lookups.categories, today]);

  return {
    data,
    plan: plan.data ?? null,
    today,
    isPending,
    error,
    refetch: () => {
      void plan.refetch();
      txs.refetch();
    },
  };
}

export const goalsQuery = queryOptions({
  queryKey: keys.goals,
  staleTime: LONG,
  queryFn: async () => {
    const rows = await must(db().from("goal").select("macro_category_id, target_percentage"));
    return new Map(rows.map((g) => [g.macro_category_id, Number(g.target_percentage)]));
  },
});

export const periodGoalsQuery = queryOptions({
  queryKey: keys.periodGoals,
  staleTime: LONG,
  queryFn: async (): Promise<PeriodGoal[]> => {
    const rows = await must(
      db()
        .from("period_goal")
        .select("*, period_goal_result(year, period_index, achieved)")
        .order("period_goal_id"),
    );
    return rows.map((g) => ({
      id: g.period_goal_id,
      macroId: g.macro_category_id,
      categoryId: g.category_id,
      unit: g.period_type,
      year: g.year,
      index: g.period_index,
      kind: g.kind,
      amount: g.amount === null ? null : Number(g.amount),
      description: g.description ?? "",
      results: g.period_goal_result.map((r) => ({
        year: r.year,
        index: r.period_index,
        achieved: r.achieved,
      })),
    }));
  },
});

export const useGoals = () => useQuery(goalsQuery);
export const usePeriodGoals = () => useQuery(periodGoalsQuery);

/* ── Patrimônio ─────────────────────────────────────────────────────────── */

export const assetsQuery = queryOptions({
  queryKey: keys.assets,
  queryFn: async () => {
    const supabase = db();
    const [fixed, variable, realEstate, vehicles, liabilities] = await Promise.all([
      must(supabase.from("fixed_income").select("*").order("investment_date", { ascending: false })),
      must(supabase.from("variable_income").select("*").order("ticker")),
      must(supabase.from("real_estate").select("*").order("purchase_date", { ascending: false })),
      must(supabase.from("vehicle").select("*").order("purchase_date", { ascending: false })),
      must(supabase.from("liability").select("*").order("start_date", { ascending: false })),
    ]);
    return { fixed, variable, realEstate, vehicles, liabilities };
  },
});

export const useAssets = () => useQuery(assetsQuery);
export type Assets = Awaited<ReturnType<NonNullable<typeof assetsQuery.queryFn>>>;

/** O que quase toda tela usa; chamado uma vez ao abrir o app. */
export function warmUp(qc: QueryClient) {
  const year = Number(todayInAppTz().slice(0, 4));
  void qc.prefetchQuery(profileQuery);
  void qc.prefetchQuery(accountsQuery);
  void qc.prefetchQuery(categoriesQuery);
  void qc.prefetchQuery(macrosQuery);
  void qc.prefetchQuery(planQuery);
  void qc.prefetchQuery(provisionalCountQuery);
  void qc.prefetchQuery(txYearQuery(year));
  // O resto espera a primeira pintura.
  window.setTimeout(() => {
    void qc.prefetchQuery(txYearQuery(year - 1));
    void qc.prefetchQuery(rulesQuery);
    void qc.prefetchQuery(goalsQuery);
    void qc.prefetchQuery(assetsQuery);
    void qc.prefetchQuery(firstDateQuery);
  }, 1200);
}
