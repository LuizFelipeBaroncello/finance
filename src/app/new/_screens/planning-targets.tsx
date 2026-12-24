"use client";

import { useMemo, useState } from "react";
import { Minus, Pencil, Plus } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Meter } from "../_charts/bars";
import { saveTargets, useSave } from "../_data/mutations";
import { keys, useGoals, useLookups, useTransactions } from "../_data/queries";
import { percent } from "../_lib/money";
import { periodOf, periodRange, type Period } from "../_lib/periods";
import { NO_CATEGORY, rollUpToMacro, sumByCategory, totals } from "../_lib/stats";
import { Dot, macroColor } from "../_ui/category";
import {
  Button,
  Card,
  Empty,
  Field,
  Gate,
  IconButton,
  MoneyInput,
  Skeleton,
  useFormat,
} from "../_ui/kit";
import { PeriodNav } from "../_ui/page";
import { Sheet, useSheet } from "../_ui/sheet";

/** Metas do mês: que fatia dos gastos cada macro deveria ter. */
export function TargetsView() {
  const [month, setMonth] = useState<Period>(() => periodOf(todayInAppTz(), "month"));
  const goals = useGoals();
  const lookups = useLookups();
  const tx = useTransactions(periodRange(month));
  const edit = useSheet();
  const fmt = useFormat();

  const view = useMemo(() => {
    const byMacro = rollUpToMacro(sumByCategory(tx.txs, "debit"), lookups.macroOf);
    const sums = totals(tx.txs);
    return {
      income: sums.in,
      spent: sums.out,
      loose: byMacro.get(NO_CATEGORY) ?? 0,
      rows: lookups.macros.map((m, i) => ({
        ...m,
        color: macroColor(i),
        value: byMacro.get(m.id) ?? 0,
        share: sums.out > 0 ? (byMacro.get(m.id) ?? 0) / sums.out : 0,
        target: (goals.data?.get(m.id) ?? 0) / 100,
      })),
    };
  }, [tx.txs, lookups, goals.data]);

  const hasTargets = view.rows.some((r) => r.target > 0);

  return (
    <>
      <div className="space-y-3 lg:space-y-4">
        <PeriodNav period={month} onChange={setMonth} units={["month"]} className="lg:max-w-sm" />
        <Gate on={[tx, goals, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
          {view.rows.length === 0 ? (
            <Card>
              <Empty title="Nenhuma macro cadastrada">
                As metas dividem os gastos entre as macro categorias.
              </Empty>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
              <Card
                title="Fatia dos gastos"
                action={
                  <Button tone="soft" size="sm" onClick={() => edit.show(true)}>
                    <Pencil className="size-4" /> Metas
                  </Button>
                }
              >
                <ul className="space-y-5">
                  {view.rows.map((r) => {
                    const over = r.target > 0 && r.share > r.target;
                    return (
                      <li key={r.id}>
                        <div className="mb-2 flex items-baseline gap-2 text-[16px]">
                          <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                          <span className="font-semibold">{percent(r.share)}</span>
                          <span className="text-[14px] text-n-ink-2">
                            {r.target > 0 ? `meta ${percent(r.target)}` : "sem meta"}
                          </span>
                        </div>
                        <Meter
                          ratio={r.share}
                          mark={r.target}
                          color={r.color}
                          label={`${r.name}: ${percent(r.share)} dos gastos`}
                        />
                        <div className="mt-2 flex justify-between text-[13px] text-n-ink-2">
                          <span>{fmt.brl(r.value)}</span>
                          {r.target > 0 && view.spent > 0 && (
                            <span className={over ? "font-medium text-n-warn" : undefined}>
                              {fmt.brl(Math.abs(r.value - r.target * view.spent))}{" "}
                              {over ? "acima da meta" : "abaixo da meta"}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-5 text-[13px] text-n-ink-2">
                  O traço preto marca a meta.
                  {view.loose > 0 && ` ${fmt.brl(view.loose)} sem macro ficam de fora das fatias.`}
                </p>
              </Card>
              {hasTargets && (
                <Budget
                  key={`${month.year}-${month.index}-${view.income}`}
                  income={view.income}
                  rows={view.rows.filter((r) => r.target > 0)}
                />
              )}
            </div>
          )}
        </Gate>
      </div>
      {edit.key > 0 && <TargetsSheet key={edit.key} open={edit.open} onClose={edit.close} />}
    </>
  );
}

/** As metas em reais, a partir de um orçamento (por padrão, o que entrou no mês). */
function Budget({
  income,
  rows,
}: {
  income: number;
  rows: { id: number; name: string; color: string; value: number; target: number }[];
}) {
  const [amount, setAmount] = useState(income);
  const fmt = useFormat();
  return (
    <Card title="As metas em reais">
      <Field
        label="Se o orçamento do mês fosse"
        hint={income > 0 && amount === income ? "É o que entrou neste mês. Mude para simular." : undefined}
      >
        {(id) => <MoneyInput id={id} value={amount} onValue={setAmount} />}
      </Field>
      {amount > 0 && (
        <ul className="mt-5 space-y-4">
          {rows.map((r) => {
            const limit = amount * r.target;
            const left = limit - r.value;
            return (
              <li key={r.id}>
                <div className="mb-1.5 flex items-center gap-2 text-[15px]">
                  <Dot color={r.color} />
                  <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                  <span>{fmt.brl(limit)}</span>
                </div>
                <Meter ratio={r.value / limit} color={r.color} label={r.name} className="h-2" />
                <p className={cn("mt-1.5 text-[13px]", left < 0 ? "font-medium text-n-warn" : "text-n-ink-2")}>
                  {left < 0 ? `Passou ${fmt.brl(-left)}` : `Ainda cabem ${fmt.brl(left)}`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function TargetsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const goals = useGoals();
  const { macros } = useLookups();
  const { run, pending } = useSave();
  const [values, setValues] = useState(() => new Map(macros.map((m) => [m.id, goals.data?.get(m.id) ?? 0])));
  const total = Math.round([...values.values()].reduce((s, v) => s + v, 0) * 100) / 100;
  const set = (id: number, value: number) =>
    setValues((v) => new Map(v).set(id, Math.max(0, Math.min(100, Math.round(value * 100) / 100))));

  async function save() {
    const saved = await run((qc) => saveTargets(qc, values), {
      invalidate: [keys.goals],
      done: "Metas salvas",
    });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Metas do mês"
      description="Que parte dos gastos vai para cada macro."
      footer={
        <Button size="lg" tone="accent" disabled={total !== 100 || pending} onClick={save}>
          {total === 100
            ? "Salvar metas"
            : total < 100
              ? `Faltam ${percent((100 - total) / 100)}`
              : `Passou ${percent((total - 100) / 100)}`}
        </Button>
      }
    >
      <ul className="space-y-5 pt-1">
        {macros.map((m, i) => {
          const value = values.get(m.id) ?? 0;
          return (
            <li key={m.id}>
              <div className="flex items-center gap-2">
                <Dot color={macroColor(i)} />
                <span className="min-w-0 flex-1 truncate text-[16px] font-medium">{m.name}</span>
                <IconButton
                  label={`Diminuir ${m.name}`}
                  className="bg-n-sunk hover:bg-n-line"
                  onClick={() => set(m.id, value - 1)}
                >
                  <Minus className="size-4" />
                </IconButton>
                <span className="w-14 text-center text-[17px] font-semibold">{percent(value / 100)}</span>
                <IconButton
                  label={`Aumentar ${m.name}`}
                  className="bg-n-sunk hover:bg-n-line"
                  onClick={() => set(m.id, value + 1)}
                >
                  <Plus className="size-4" />
                </IconButton>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={value}
                aria-label={`Meta de ${m.name}`}
                onChange={(e) => set(m.id, Number(e.target.value))}
                // Arrastar aqui não pode puxar a folha para baixo.
                data-base-ui-swipe-ignore
                className="n-range mt-1"
                style={{ "--v": `${value}%`, "--c": macroColor(i) } as React.CSSProperties}
              />
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
