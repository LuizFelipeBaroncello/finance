"use client";

import { useMemo } from "react";
import {
  queryOptions,
  useQueries,
  useQuery,
  type QueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import type { CarPlan } from "@/lib/car/engine";
import { todayInAppTz } from "@/lib/dates";
import { settingsFromRow } from "@/lib/housing/settings";
import { classifyExistingRowsWith } from "@/lib/transactions/classify-existing";
import type { ProvisionalRow } from "@/lib/transactions/types";
import { cellKey, cellsOf, dueNow, linkedIds, type BillData } from "../_lib/bills";
import type { FreeSpendingPlan, PlannedExpense } from "../_lib/free-spending";
import { computeFreeSpending, HISTORY_DAYS } from "../_lib/free-spending";
import type { PeriodGoal } from "../_lib/goals";
import type { HouseSplit } from "../_lib/house-split";
import type { Allocation, BufferEntry } from "../_lib/month-plan";
import type { HomePosition } from "../_lib/next-home";
import { addDays, type Range } from "../_lib/periods";
import { growthSince, splitItems, splitTotals, type Snapshot, type SnapshotItems } from "../_lib/wealth-history";
import { duplicateWindow, flagDuplicates } from "../_lib/review";
import type { Account, Category, Kind, Macro, Rule, Tx } from "../_lib/types";
import { db, every, maybe, must, optional } from "./db";
import { useToday } from "./today";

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
  bills: ["bills"] as const,
  houseSplit: ["house-split"] as const,
  allocations: ["allocations"] as const,
  buffer: ["buffer"] as const,
  assets: ["assets"] as const,
  wealthHistory: ["wealth-history"] as const,
  investmentMoves: ["investment-moves"] as const,
  pluggyItems: ["pluggy-items"] as const,
  housing: ["housing"] as const,
  carPlan: ["car-plan"] as const,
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

/** Uma lista por intervalo, na mesma ordem; baixa só os anos que eles tocam. */
export function useTransactionsIn(ranges: Range[]) {
  const years = new Set<number>();
  for (const { from, to } of ranges) {
    for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) years.add(y);
  }
  const all = useQueries({
    queries: [...years].sort((a, b) => b - a).map(txYearQuery),
    combine: combineYears,
  });
  // Os intervalos chegam em um array novo a cada desenho; o texto deles, não.
  const key = ranges.map((r) => `${r.from} ${r.to}`).join();
  return useMemo(
    () => ({
      ...all,
      lists: key.split(",").map((range) => {
        const [from, to] = range.split(" ");
        return all.txs.filter((t) => t.date >= from && t.date <= to);
      }),
    }),
    [all, key],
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

/** Junta plano, contas, gastos e categorias; `data` é null quando ainda não há plano. */
export function useFreeSpending() {
  const today = useToday();
  const plan = usePlan();
  const bills = useBills();
  const lookups = useLookups();
  const history = addDays(today, -HISTORY_DAYS);
  const start = plan.data?.plan?.start_date;
  const txs = useTransactions({ from: start && start < history ? start : history, to: today });

  const isPending = plan.isPending || bills.isPending || txs.isPending || lookups.queries.some((q) => q.isPending);
  const error = plan.error ?? bills.error ?? txs.error ?? lookups.queries.find((q) => q.error)?.error ?? null;

  const data = useMemo(() => {
    if (isPending || error || !plan.data?.plan || !bills.data) return null;
    return computeFreeSpending({
      plan: plan.data.plan,
      monthOverrides: plan.data.monthOverrides,
      planned: plan.data.planned,
      bills: bills.data,
      txs: txs.txs,
      categories: lookups.categories,
      today,
    });
  }, [isPending, error, plan.data, bills.data, txs.txs, lookups.categories, today]);

  return {
    data,
    plan: plan.data ?? null,
    today,
    isPending,
    error,
    refetch: () => {
      void plan.refetch();
      void bills.refetch();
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

/* ── Contas previstas e caixa buffer ────────────────────────────────────── */

export const billsQuery = queryOptions({
  queryKey: keys.bills,
  queryFn: async (): Promise<BillData> => {
    const supabase = db();
    const [bills, months] = await Promise.all([
      must(supabase.from("planned_bill").select("*").order("due_day").order("planned_bill_id")),
      every((from, to) =>
        supabase
          .from("planned_bill_month")
          .select("planned_bill_id, month, amount, skipped, paid, trans_id")
          .order("month")
          .order("planned_bill_id")
          .range(from, to),
      ),
    ]);
    return {
      bills: bills.map((b) => ({
        id: b.planned_bill_id,
        direction: b.direction,
        name: b.name,
        amount: Number(b.amount),
        dueDay: b.due_day,
        payment: b.payment,
        months: b.months,
        start: b.start_month.slice(0, 7),
        end: b.end_month?.slice(0, 7) ?? null,
        categoryId: b.category_id,
        matchText: b.match_text ?? "",
        notify: b.notify,
        fixed: b.is_fixed,
        house: b.is_house,
      })),
      months: new Map(
        months.map((m) => {
          const month = m.month.slice(0, 7);
          return [
            cellKey(m.planned_bill_id, month),
            {
              billId: m.planned_bill_id,
              month,
              amount: m.amount === null ? null : Number(m.amount),
              skipped: m.skipped,
              paid: m.paid,
              txId: m.trans_id,
            },
          ];
        }),
      ),
    };
  },
});

export const allocationsQuery = queryOptions({
  queryKey: keys.allocations,
  queryFn: async (): Promise<Allocation[]> => {
    const rows = await must(
      db().from("month_allocation").select("*").order("month", { ascending: false }).order("month_allocation_id"),
    );
    return rows.map((a) => ({
      id: a.month_allocation_id,
      month: a.month.slice(0, 7),
      name: a.name,
      amount: Number(a.amount),
      macroIds: a.macro_category_ids.map(Number),
      categoryIds: a.category_ids.map(Number),
    }));
  },
});

export const bufferQuery = queryOptions({
  queryKey: keys.buffer,
  queryFn: async (): Promise<BufferEntry[]> => {
    const rows = await every((from, to) =>
      db()
        .from("buffer_entry")
        .select("buffer_entry_id, date, month, amount, note")
        .order("date", { ascending: false })
        .order("buffer_entry_id", { ascending: false })
        .range(from, to),
    );
    return rows.map((e) => ({
      id: e.buffer_entry_id,
      date: e.date,
      month: e.month?.slice(0, 7) ?? null,
      amount: Number(e.amount),
      note: e.note ?? "",
    }));
  },
});

export const houseSplitQuery = queryOptions({
  queryKey: keys.houseSplit,
  queryFn: async (): Promise<HouseSplit | null> => {
    const row = await maybe(db().from("house_split").select("*").maybeSingle());
    return (
      row && {
        mySalary: Number(row.my_salary),
        partnerName: row.partner_name,
        partnerSalary: Number(row.partner_salary),
      }
    );
  },
});

export const useHouseSplit = () => useQuery(houseSplitQuery);
export const useBills = () => useQuery(billsQuery);
/** Contas de uma sequência de meses (YYYY-MM) com o extrato em volta, para os vínculos. */
export function useBillCells(months: string[]) {
  const today = useToday();
  const bills = useBills();
  const [first, last] = [months[0], months[months.length - 1]];
  // Um mês de margem: a conta do dia 2 pode ter sido paga no fim do anterior.
  const txs = useTransactions({ from: addDays(`${first}-01`, -31), to: addDays(`${last}-28`, 34) });
  const data = bills.data;
  const view = useMemo(
    () =>
      data && {
        data,
        cells: [...cellsOf(data, months, txs.txs, today).values()].flat(),
        linked: linkedIds(data),
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a sequência é definida pelas pontas
    [data, first, last, txs.txs, today],
  );
  return { bills, txs, today, view };
}

/** O que pede atenção agora; é o que o contador vermelho mostra. */
export function useBillAlerts() {
  const month = useToday().slice(0, 7);
  const months = useMemo(() => [month], [month]);
  const { bills, txs, today, view } = useBillCells(months);
  const due = useMemo(() => (view ? dueNow(view.data, txs.txs, today) : []), [view, txs.txs, today]);
  return { due, bills, today };
}

export const useAllocations = () => useQuery(allocationsQuery);
export const useBuffer = () => useQuery(bufferQuery);

/* ── Patrimônio ─────────────────────────────────────────────────────────── */

export const assetsQuery = queryOptions({
  queryKey: keys.assets,
  queryFn: async () => {
    const supabase = db();
    const [fixed, variable, realEstate, vehicles, liabilities, investments] = await Promise.all([
      must(supabase.from("fixed_income").select("*").order("investment_date", { ascending: false })),
      must(supabase.from("variable_income").select("*").order("ticker")),
      must(supabase.from("real_estate").select("*").order("purchase_date", { ascending: false })),
      must(supabase.from("vehicle").select("*").order("purchase_date", { ascending: false })),
      must(supabase.from("liability").select("*").order("start_date", { ascending: false })),
      optional(supabase.from("investment").select("*").order("balance", { ascending: false })),
    ]);
    return { fixed, variable, realEstate, vehicles, liabilities, investments };
  },
});

export const useAssets = () => useQuery(assetsQuery);
export type Assets = Awaited<ReturnType<NonNullable<typeof assetsQuery.queryFn>>>;

const SNAPSHOT_COLUMNS =
  "snapshot_date, fixed, variable, funds, real_estate, vehicles, debts, invested, source, notes" as const;

/** Histórico do patrimônio, da foto mais antiga à mais nova. */
export const wealthHistoryQuery = queryOptions({
  queryKey: keys.wealthHistory,
  queryFn: async (): Promise<Snapshot[]> => {
    const rows = await every((from, to) =>
      db().from("wealth_snapshot").select(SNAPSHOT_COLUMNS).order("snapshot_date").range(from, to),
    );
    return rows.map((s) => ({
      date: s.snapshot_date,
      fixed: Number(s.fixed),
      variable: Number(s.variable),
      funds: Number(s.funds),
      realEstate: Number(s.real_estate),
      vehicles: Number(s.vehicles),
      debts: Number(s.debts),
      invested: Number(s.invested),
      source: s.source,
      notes: s.notes ?? "",
    }));
  },
});

export const useWealthHistory = () => useQuery(wealthHistoryQuery);

type RawItem = { k: string; id: number; n: string; v: number; c: number };

/** Itens das fotos pedidas, em ordem de data. */
export function useSnapshotItems(dates: string[]) {
  return useQuery({
    queryKey: [...keys.wealthHistory, "items", ...dates],
    enabled: dates.length > 0,
    queryFn: async (): Promise<SnapshotItems[]> => {
      const rows = await must(
        db().from("wealth_snapshot").select("snapshot_date, items").in("snapshot_date", dates).order("snapshot_date"),
      );
      return rows.map((r) => ({
        date: r.snapshot_date,
        items: (r.items as RawItem[]).map((i) => ({
          kind: i.k,
          id: i.id,
          name: i.n,
          value: Number(i.v),
          cost: Number(i.c),
        })),
      }));
    },
  });
}

/** O que mudou desde `from`, com a parte de rendimento e a de aporte dos investimentos. */
export function useGrowth(history: Snapshot[], from: string) {
  const growth = growthSince(history, from);
  const typed = growth?.start.source === "manual" || growth?.last.source === "manual";
  const items = useSnapshotItems(growth && !typed ? [growth.start.date, growth.last.date] : []);
  const split = !growth
    ? null
    : typed
      ? splitTotals(growth.start, growth.last)
      : items.data?.length === 2
        ? splitItems(items.data[0].items, items.data[1].items)
        : null;
  return { growth, split };
}

/** Bancos e corretoras conectados, com a última busca de investimentos. */
export const pluggyItemsQuery = queryOptions({
  queryKey: keys.pluggyItems,
  queryFn: () =>
    must(db().from("pluggy_item").select("item_id, name, investments_synced_at").order("created_at")),
});

export function useInvestmentMoves(investmentId?: number, limit = 30) {
  return useQuery({
    queryKey: [...keys.investmentMoves, investmentId ?? "all", limit],
    queryFn: async () => {
      const query = db()
        .from("investment_transaction")
        .select("pluggy_transaction_id, investment_id, date, type, amount, description")
        .order("date", { ascending: false })
        .order("pluggy_transaction_id")
        .limit(limit);
      const rows = await must(investmentId === undefined ? query : query.eq("investment_id", investmentId));
      return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
    },
  });
}

/* ── Próximo imóvel e carro ─────────────────────────────────────────────── */

/** Premissas do imóvel e a última posição salva; null no que ainda não existe. */
export const housingQuery = queryOptions({
  queryKey: keys.housing,
  queryFn: async () => {
    const [settings, saved] = await Promise.all([
      maybe(db().from("housing_settings").select("*").maybeSingle()),
      maybe(
        db().from("housing_snapshot").select("*").order("snapshot_date", { ascending: false }).limit(1).maybeSingle(),
      ),
    ]);
    return {
      settings: settingsFromRow(settings),
      saved: saved && {
        date: saved.snapshot_date,
        position: {
          invested: Number(saved.invested_total),
          houseFund: Number(saved.house_fund ?? 0),
          liquidReserve: Number(saved.liquid_reserve),
          currentHomeValue: Number(saved.current_home_value),
          currentHomeDebt: Number(saved.current_home_debt),
          carValue: Number(saved.car_value),
          fgtsBalance: Number(saved.fgts_balance),
        } satisfies HomePosition,
      },
    };
  },
});

export const useHousing = () => useQuery(housingQuery);

/** Como `CarPlan`, com null no que vem do patrimônio e do extrato. */
export type CarSettings = Omit<CarPlan, "tradeIn" | "monthlyIncome"> & {
  tradeIn: number | null;
  monthlyIncome: number | null;
};

export const CAR_DEFAULTS: CarSettings = {
  price: 0,
  tradeIn: null,
  saved: 0,
  monthlySaving: 0,
  monthlyIncome: null,
  maxIncomePct: 0.15,
  purchaseCostsPct: 0.02,
  interestMonthly: 0.017,
  termMonths: 48,
  insurancePctAnnual: 0.05,
  taxPctAnnual: 0.04,
  runningMonthly: 0,
  depreciationAnnual: 0.1,
  priceGrowthAnnual: 0.04,
  returnAnnual: 0.1,
};

export const carPlanQuery = queryOptions({
  queryKey: keys.carPlan,
  queryFn: async (): Promise<CarSettings> => {
    const row = await maybe(db().from("car_plan").select("*").maybeSingle());
    if (!row) return CAR_DEFAULTS;
    return {
      price: Number(row.price),
      tradeIn: row.trade_in === null ? null : Number(row.trade_in),
      saved: Number(row.saved),
      monthlySaving: Number(row.monthly_saving),
      monthlyIncome: row.monthly_income === null ? null : Number(row.monthly_income),
      maxIncomePct: Number(row.max_income_pct),
      purchaseCostsPct: Number(row.purchase_costs_pct),
      interestMonthly: Number(row.interest_monthly),
      termMonths: row.term_months,
      insurancePctAnnual: Number(row.insurance_pct_annual),
      taxPctAnnual: Number(row.tax_pct_annual),
      runningMonthly: Number(row.running_monthly),
      depreciationAnnual: Number(row.depreciation_annual),
      priceGrowthAnnual: Number(row.price_growth_annual),
      returnAnnual: Number(row.return_annual),
    };
  },
});

export const useCarPlan = () => useQuery(carPlanQuery);

/** O que quase toda tela usa; chamado uma vez ao abrir o app. */
export function warmUp(qc: QueryClient) {
  const year = Number(todayInAppTz().slice(0, 4));
  void qc.prefetchQuery(profileQuery);
  void qc.prefetchQuery(accountsQuery);
  void qc.prefetchQuery(categoriesQuery);
  void qc.prefetchQuery(macrosQuery);
  void qc.prefetchQuery(planQuery);
  void qc.prefetchQuery(billsQuery);
  void qc.prefetchQuery(provisionalCountQuery);
  void qc.prefetchQuery(txYearQuery(year));
  // O resto espera a primeira pintura.
  window.setTimeout(() => {
    void qc.prefetchQuery(txYearQuery(year - 1));
    void qc.prefetchQuery(rulesQuery);
    void qc.prefetchQuery(goalsQuery);
    void qc.prefetchQuery(assetsQuery);
    void qc.prefetchQuery(firstDateQuery);
    void qc.prefetchQuery(allocationsQuery);
  }, 1200);
}
