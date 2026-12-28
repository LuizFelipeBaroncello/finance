"use client";

import { useState } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { settingsToRow, type HousingSettings } from "@/lib/housing/settings";
import { findRuleIdsWithPattern, saveRuleForPattern } from "@/lib/transactions/save-rule";
import type { ProvisionalRow } from "@/lib/transactions/types";
import { cellKey, type Bill, type BillData, type BillMonth, type Match } from "../_lib/bills";
import type { PastedBill } from "../_lib/bills-paste";
import type { FreeSpendingPlan } from "../_lib/free-spending";
import type { PeriodGoal } from "../_lib/goals";
import type { HouseSplit } from "../_lib/house-split";
import type { Allocation } from "../_lib/month-plan";
import type { HomePosition } from "../_lib/next-home";
import type { Snapshot } from "../_lib/wealth-history";
import type { Period } from "../_lib/periods";
import type { Kind, Tx } from "../_lib/types";
import { toast } from "../_ui/toast";
import { db, must, ok, pool } from "./db";
import { clientId, compareTx, keys, type CarSettings } from "./queries";

/**
 * Roda uma gravação, avisa o resultado e revalida o que mudou.
 * `run` devolve true quando deu certo, para a tela fechar a folha.
 */
export function useSave() {
  const qc = useQueryClient();
  const [pending, setPending] = useState(false);

  async function run(
    action: (qc: QueryClient) => Promise<unknown>,
    options: { invalidate: readonly QueryKey[]; done?: string },
  ): Promise<boolean> {
    setPending(true);
    try {
      await action(qc);
      if (options.done) toast(options.done);
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Não foi possível salvar.", "error");
      return false;
    } finally {
      setPending(false);
      // Revalida também em caso de erro: a gravação pode ter ido pela metade.
      for (const queryKey of options.invalidate) void qc.invalidateQueries({ queryKey });
    }
  }

  return { run, pending };
}

/* ── Transações ─────────────────────────────────────────────────────────── */

export type TxDraft = {
  id: number | null;
  accountId: number;
  date: string;
  description: string;
  amount: number;
  type: Kind;
  categoryIds: number[];
};

const yearOf = (date: string) => Number(date.slice(0, 4));

/** Aplica no cache antes da rede responder. */
function patchCache(qc: QueryClient, removeId: number | null, add: Tx | null) {
  if (removeId != null) {
    qc.setQueriesData<Tx[]>({ queryKey: keys.tx }, (list) => list?.filter((t) => t.id !== removeId));
  }
  if (add) {
    qc.setQueryData<Tx[]>(keys.txYear(yearOf(add.date)), (list) =>
      list ? [...list, add].sort(compareTx) : list,
    );
  }
}

async function setCategories(transId: number, categoryIds: number[]) {
  const supabase = db();
  await ok(supabase.from("re_category_transaction").delete().eq("trans_id", transId));
  if (categoryIds.length > 0) {
    await ok(
      supabase
        .from("re_category_transaction")
        .insert(categoryIds.map((category_id) => ({ trans_id: transId, category_id }))),
    );
  }
}

export async function saveTx(qc: QueryClient, draft: TxDraft, original: Tx | null) {
  await qc.cancelQueries({ queryKey: keys.tx });
  // Transferência importada pode ser negativa (saída); a edição preserva o sinal.
  const sign = original?.type === "transfer" && draft.type === "transfer" && original.signed < 0 ? -1 : 1;
  const row = {
    account_id: draft.accountId,
    date: draft.date,
    description: draft.description.trim(),
    amount: sign * draft.amount,
    type: draft.type,
  };
  const { id } = draft;
  const next: Tx = { ...draft, id: id ?? -Date.now(), description: row.description, signed: row.amount };
  patchCache(qc, id, next);

  if (id == null) {
    const created = await must(
      db().from("transaction").insert(row).select("trans_id").single(),
    );
    if (draft.categoryIds.length > 0) await setCategories(created.trans_id, draft.categoryIds);
    return;
  }
  await ok(db().from("transaction").update(row).eq("trans_id", id));
  await setCategories(id, draft.categoryIds);
}

export async function deleteTx(qc: QueryClient, id: number) {
  await qc.cancelQueries({ queryKey: keys.tx });
  patchCache(qc, id, null);
  await ok(db().from("transaction").delete().eq("trans_id", id));
}

/* ── Revisão ────────────────────────────────────────────────────────────── */

export type ReviewOutcome = { confirmed: number; discarded: number; failed: Map<number, string> };

/** Confirma (ou descarta) as linhas escolhidas; cada falha volta com seu motivo. */
export async function confirmReview(rows: ProvisionalRow[]): Promise<ReviewOutcome> {
  const supabase = db();
  const outcome: ReviewOutcome = { confirmed: 0, discarded: 0, failed: new Map() };

  const discard = rows.filter((r) => r.ignored).map((r) => r.transId);
  if (discard.length > 0) {
    const { error } = await supabase
      .from("transaction")
      .delete()
      .in("trans_id", discard)
      .eq("is_provisional", true);
    if (error) discard.forEach((id) => outcome.failed.set(id, error.message));
    else outcome.discarded = discard.length;
  }

  await pool(
    rows.filter((r) => !r.ignored),
    6,
    async (row) => {
      try {
        // A categoria vai antes: se algo falhar no meio, a transação continua
        // provisória e reaparece na revisão, em vez de entrar sem categoria.
        const isTransfer = row.suggestedType === "transfer";
        await setCategories(
          row.transId,
          !isTransfer && row.suggestedCategoryId != null ? [row.suggestedCategoryId] : [],
        );
        await ok(
          supabase
            .from("transaction")
            .update({
              date: row.date,
              description: row.description,
              amount: row.amount,
              type: row.suggestedType,
              is_provisional: false,
            })
            .eq("trans_id", row.transId),
        );
        outcome.confirmed += 1;
      } catch (e) {
        outcome.failed.set(row.transId, e instanceof Error ? e.message : "Erro ao confirmar");
      }
    },
  );
  return outcome;
}

export async function saveRule(
  qc: QueryClient,
  input: { pattern: string; categoryId: number; priority?: number },
) {
  const result = await saveRuleForPattern(db(), { ...input, clientId: await clientId(qc) });
  if (result.error) throw new Error(result.error);
}

export async function updateRule(
  id: number,
  input: { pattern: string; categoryId: number; priority: number },
) {
  const patch = {
    category_id: input.categoryId,
    priority: input.priority,
    updated_at: new Date().toISOString(),
  };
  const pattern = input.pattern.trim();
  await ok(db().from("classification_rule").update({ ...patch, pattern }).eq("rule_id", id));
  // Cópias com o mesmo texto seguem a edição; senão a antiga continuaria valendo.
  const same = await findRuleIdsWithPattern(db(), pattern, id);
  if ("error" in same) throw new Error(same.error);
  if (same.ids.length > 0) {
    await ok(db().from("classification_rule").update(patch).in("rule_id", same.ids));
  }
}

/* ── Cadastros ──────────────────────────────────────────────────────────── */

/** Tabelas simples do usuário: uma linha por item, com client_id. */
export const TABLES = {
  account: "account_id",
  category: "category_id",
  institution: "institution_id",
  classification_rule: "rule_id",
  fixed_income: "fixed_income_id",
  variable_income: "variable_income_id",
  real_estate: "real_estate_id",
  vehicle: "vehicle_id",
  liability: "liability_id",
  period_goal: "period_goal_id",
  free_spending_planned: "free_spending_planned_id",
  planned_bill: "planned_bill_id",
  month_allocation: "month_allocation_id",
  buffer_entry: "buffer_entry_id",
} as const;

export type Table = keyof typeof TABLES;
export type RowValues = Record<string, string | number | boolean | null>;

/** Cria (`id` null) ou altera. Os tipos gerados não cobrem tabela dinâmica, daí os casts. */
export async function saveRow(
  qc: QueryClient,
  table: Table,
  id: number | null,
  row: Record<string, RowValues[string] | number[]>,
) {
  const target = db().from(table as "institution");
  if (id === null) {
    await ok(target.insert({ ...row, client_id: await clientId(qc) } as never));
  } else {
    await ok(target.update(row as never).eq(TABLES[table] as "institution_id", id));
  }
}

export async function deleteRow(table: Table, id: number) {
  await ok(
    db()
      .from(table as "institution")
      .delete()
      .eq(TABLES[table] as "institution_id", id),
  );
}

/* ── Contas previstas ───────────────────────────────────────────────────── */

const firstDay = (month: string) => `${month}-01`;

export type BillDraft = Omit<Bill, "id">;

const toBillRow = (b: BillDraft) => ({
  direction: b.direction,
  name: b.name.trim(),
  amount: b.amount,
  due_day: b.dueDay,
  payment: b.direction === "in" ? ("debit" as const) : b.payment,
  months: b.months,
  start_month: firstDay(b.start),
  end_month: b.end && firstDay(b.end),
  category_id: b.categoryId,
  match_text: b.matchText.trim() || null,
  notify: b.notify,
  is_fixed: b.fixed,
  is_house: b.direction === "out" && b.house,
});

export const saveBill = (qc: QueryClient, id: number | null, draft: BillDraft) =>
  saveRow(qc, "planned_bill", id, toBillRow(draft));

const toMonthRow = (m: BillMonth) => ({
  planned_bill_id: m.billId,
  month: firstDay(m.month),
  amount: m.amount,
  skipped: m.skipped,
  paid: m.paid,
  trans_id: m.txId,
});

/** Grava o que é próprio do mês; voltando tudo ao padrão, a linha sai do banco. */
export async function saveBillMonth(qc: QueryClient, next: BillMonth) {
  await qc.cancelQueries({ queryKey: keys.bills });
  const key = cellKey(next.billId, next.month);
  const isDefault = next.amount === null && !next.skipped && !next.paid && next.txId === null;
  qc.setQueryData<BillData>(keys.bills, (data) => {
    if (!data) return data;
    const months = new Map(data.months);
    if (isDefault) months.delete(key);
    else months.set(key, next);
    return { ...data, months };
  });
  const table = db().from("planned_bill_month");
  await ok(
    isDefault
      ? table.delete().eq("planned_bill_id", next.billId).eq("month", firstDay(next.month))
      : table.upsert(toMonthRow(next), { onConflict: "planned_bill_id,month" }),
  );
}

/** Vincula de uma vez os pagamentos encontrados no extrato. */
export async function linkMatches(matches: Match[]) {
  await ok(
    db()
      .from("planned_bill_month")
      .upsert(
        matches.map(({ cell, tx }) =>
          toMonthRow({
            billId: cell.bill.id,
            month: cell.month,
            amount: cell.own?.amount ?? null,
            skipped: false,
            paid: false,
            txId: tx.id,
          }),
        ),
        { onConflict: "planned_bill_id,month" },
      ),
  );
}

/** Cria as contas coladas da planilha com os valores de cada mês. */
export async function createPastedBills(qc: QueryClient, pasted: PastedBill[]) {
  const client_id = await clientId(qc);
  const created = await must(
    db()
      .from("planned_bill")
      .insert(
        pasted.map((p) => ({
          ...toBillRow({ ...p, categoryId: null, matchText: "", notify: true, fixed: true, house: false }),
          client_id,
        })),
      )
      .select("planned_bill_id"),
  );
  const months = pasted.flatMap((p, i) =>
    p.overrides.map((o) =>
      toMonthRow({ billId: created[i].planned_bill_id, month: o.month, amount: o.amount, skipped: o.skipped, paid: false, txId: null }),
    ),
  );
  if (months.length > 0) await ok(db().from("planned_bill_month").insert(months));
}

/** Inverte a marca "conta da casa" destas contas. */
export async function toggleHouseBills(bills: Bill[]) {
  for (const house of [true, false]) {
    const ids = bills.filter((b) => b.house !== house).map((b) => b.id);
    if (ids.length > 0) await ok(db().from("planned_bill").update({ is_house: house }).in("planned_bill_id", ids));
  }
}

export async function saveHouseSplit(qc: QueryClient, s: HouseSplit) {
  await ok(
    db()
      .from("house_split")
      .upsert(
        {
          client_id: await clientId(qc),
          my_salary: s.mySalary,
          partner_name: s.partnerName,
          partner_salary: s.partnerSalary,
        },
        { onConflict: "client_id" },
      ),
  );
}

/* ── Plano do mês e caixa buffer ────────────────────────────────────────── */

export const saveAllocation = (qc: QueryClient, id: number | null, a: Omit<Allocation, "id">) =>
  saveRow(qc, "month_allocation", id, {
    month: firstDay(a.month),
    name: a.name.trim(),
    amount: a.amount,
    macro_category_ids: a.macroIds,
    category_ids: a.categoryIds,
  });

/** Repete em `month` as fatias de outro mês; as que já existem ficam como estão. */
export async function copyAllocations(qc: QueryClient, from: Allocation[], month: string) {
  const client_id = await clientId(qc);
  await ok(
    db()
      .from("month_allocation")
      .upsert(
        from.map((a) => ({
          client_id,
          month: firstDay(month),
          name: a.name,
          amount: a.amount,
          macro_category_ids: a.macroIds,
          category_ids: a.categoryIds,
        })),
        { onConflict: "client_id,month,name", ignoreDuplicates: true },
      ),
  );
}

export const saveBufferEntry = (
  qc: QueryClient,
  entry: { date: string; month: string | null; amount: number; note: string },
) =>
  saveRow(qc, "buffer_entry", null, {
    date: entry.date,
    month: entry.month && firstDay(entry.month),
    amount: entry.amount,
    note: entry.note.trim() || null,
  });

/* ── Patrimônio ─────────────────────────────────────────────────────────── */

/** Mudar um item também muda a foto de hoje. */
export const WEALTH_KEYS = [keys.assets, keys.wealthHistory];

/** Atualiza de uma vez o valor de hoje de vários itens. */
export async function saveCurrentValues(
  qc: QueryClient,
  changes: { table: Table; id: number; column: string; value: number }[],
) {
  // Um por vez: cada gravação refaz a foto do dia e todas disputariam a mesma linha.
  for (const c of changes) await saveRow(qc, c.table, c.id, { [c.column]: c.value });
}

export type SnapshotDraft = Pick<
  Snapshot,
  "date" | "fixed" | "variable" | "funds" | "realEstate" | "vehicles" | "debts" | "invested" | "notes"
>;

/** Registro de uma data passada, digitado pela pessoa. */
export async function saveSnapshot(qc: QueryClient, s: SnapshotDraft) {
  await ok(
    db()
      .from("wealth_snapshot")
      .upsert(
        {
          client_id: await clientId(qc),
          snapshot_date: s.date,
          fixed: s.fixed,
          variable: s.variable,
          funds: s.funds,
          real_estate: s.realEstate,
          vehicles: s.vehicles,
          debts: s.debts,
          invested: s.invested,
          notes: s.notes.trim() || null,
          source: "manual",
        },
        { onConflict: "client_id,snapshot_date" },
      ),
  );
}

export const deleteSnapshot = (date: string) =>
  ok(db().from("wealth_snapshot").delete().eq("snapshot_date", date));

/** Como uma posição importada conta: escondida ou no lugar de um cadastro manual. */
export const saveInvestmentChoice = (
  id: number,
  choice: {
    is_hidden?: boolean;
    replaces_fixed_income_id?: number | null;
    replaces_variable_income_id?: number | null;
  },
) => ok(db().from("investment").update(choice).eq("investment_id", id));

export const disconnectItem = (itemId: string) => ok(db().from("pluggy_item").delete().eq("item_id", itemId));

/* ── Próximo imóvel e carro ─────────────────────────────────────────────── */

export async function saveHousingSettings(qc: QueryClient, settings: HousingSettings) {
  await ok(
    db()
      .from("housing_settings")
      .upsert(
        { ...settingsToRow(settings), client_id: await clientId(qc), updated_at: new Date().toISOString() } as never,
        { onConflict: "client_id" },
      ),
  );
}

export async function saveHousingPosition(qc: QueryClient, date: string, p: HomePosition) {
  await ok(
    db()
      .from("housing_snapshot")
      .upsert(
        {
          client_id: await clientId(qc),
          snapshot_date: date,
          invested_total: p.invested,
          house_fund: p.houseFund,
          liquid_reserve: p.liquidReserve,
          current_home_value: p.currentHomeValue,
          current_home_debt: p.currentHomeDebt,
          car_value: p.carValue,
          fgts_balance: p.fgtsBalance,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "client_id,snapshot_date" },
      ),
  );
}

export async function saveCarPlan(qc: QueryClient, c: CarSettings) {
  await ok(
    db()
      .from("car_plan")
      .upsert(
        {
          client_id: await clientId(qc),
          price: c.price,
          trade_in: c.tradeIn,
          saved: c.saved,
          monthly_saving: c.monthlySaving,
          monthly_income: c.monthlyIncome,
          max_income_pct: c.maxIncomePct,
          purchase_costs_pct: c.purchaseCostsPct,
          interest_monthly: c.interestMonthly,
          term_months: c.termMonths,
          insurance_pct_annual: c.insurancePctAnnual,
          tax_pct_annual: c.taxPctAnnual,
          running_monthly: c.runningMonthly,
          depreciation_annual: c.depreciationAnnual,
          price_growth_annual: c.priceGrowthAnnual,
          return_annual: c.returnAnnual,
        },
        { onConflict: "client_id" },
      ),
  );
}

/* ── Planejamento ───────────────────────────────────────────────────────── */

export async function savePlan(qc: QueryClient, plan: FreeSpendingPlan) {
  await ok(
    db()
      .from("free_spending_plan")
      .upsert(
        { ...plan, client_id: await clientId(qc), updated_at: new Date().toISOString() },
        { onConflict: "client_id" },
      ),
  );
}

/** Aporte de um mês (YYYY-MM); null volta ao valor padrão do plano. */
export async function saveMonthAmount(qc: QueryClient, month: string, amount: number | null) {
  const client_id = await clientId(qc);
  const date = `${month}-01`;
  const table = db().from("free_spending_month");
  await ok(
    amount === null
      ? table.delete().eq("client_id", client_id).eq("month", date)
      : table.upsert(
          { client_id, month: date, amount, updated_at: new Date().toISOString() },
          { onConflict: "client_id,month" },
        ),
  );
}

export async function saveTargets(qc: QueryClient, targets: Map<number, number>) {
  const client_id = await clientId(qc);
  await ok(
    db()
      .from("goal")
      .upsert(
        [...targets].map(([macro_category_id, target_percentage]) => ({
          client_id,
          macro_category_id,
          target_percentage,
        })),
        { onConflict: "client_id,macro_category_id" },
      ),
  );
}

export function savePeriodGoal(
  qc: QueryClient,
  id: number | null,
  goal: Omit<PeriodGoal, "id" | "results">,
) {
  return saveRow(qc, "period_goal", id, {
    macro_category_id: goal.macroId,
    category_id: goal.categoryId,
    period_type: goal.unit,
    year: goal.year,
    period_index: goal.index,
    kind: goal.kind,
    amount: goal.amount,
    description: goal.description.trim() || null,
  });
}

/** Marca a meta como atingida ou não em um período; null volta a "em aberto". */
export async function saveGoalResult(
  qc: QueryClient,
  goalId: number,
  { year, index }: Period,
  achieved: boolean | null,
) {
  await qc.cancelQueries({ queryKey: keys.periodGoals });
  qc.setQueryData<PeriodGoal[]>(keys.periodGoals, (list) =>
    list?.map((g) => {
      if (g.id !== goalId) return g;
      const others = g.results.filter((r) => r.year !== year || r.index !== index);
      return { ...g, results: achieved === null ? others : [...others, { year, index, achieved }] };
    }),
  );
  const table = db().from("period_goal_result");
  await ok(
    achieved === null
      ? table.delete().eq("period_goal_id", goalId).eq("year", year).eq("period_index", index)
      : table.upsert(
          {
            period_goal_id: goalId,
            year,
            period_index: index,
            achieved,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "period_goal_id,year,period_index" },
        ),
  );
}
