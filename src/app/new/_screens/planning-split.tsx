"use client";

import { useMemo, useState } from "react";
import { ListChecks, Pencil, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { StackBar } from "../_charts/bars";
import { saveHouseSplit, toggleHouseBills, useSave } from "../_data/mutations";
import { keys, useBillCells, useBills, useHouseSplit } from "../_data/queries";
import { useToday } from "../_data/today";
import { monthsOfYear, type Bill, type Cell } from "../_lib/bills";
import { monthlyAverage, monthlyIncome, myShare, splitCells, type HouseSplit } from "../_lib/house-split";
import { percent } from "../_lib/money";
import { monthName, type Period } from "../_lib/periods";
import { monthKey, monthOf, useBillSheets } from "../_ui/bill-sheets";
import {
  BigMoney,
  Button,
  Card,
  Empty,
  Field,
  Gate,
  Money,
  MoneyInput,
  Row,
  Skeleton,
  TextInput,
  Toggle,
  useFormat,
} from "../_ui/kit";
import { PeriodNav } from "../_ui/page";
import { NavLink } from "../_ui/router";
import { Sheet, useSheet } from "../_ui/sheet";

const MINE = "var(--n-m1)";
const PARTNER = "var(--n-m4)";

export function HouseSplitView() {
  const [chosen, setChosen] = useState<Period | null>(null);
  const now = useToday().slice(0, 7);
  const all = useBills();
  // Antes de as contas da casa começarem não há o que dividir: abre no primeiro mês delas.
  const first = all.data?.bills.filter((b) => b.house).map((b) => b.start).sort()[0];
  const period = chosen ?? monthOf(first && first > now ? first : now);
  const month = monthKey(period);
  const months = useMemo(() => monthsOfYear(period.year), [period.year]);
  const { bills, txs, today, view } = useBillCells(months);
  const split = useHouseSplit();
  const sheets = useBillSheets(today);
  const salaries = useSheet();
  const picker = useSheet();
  const out = view?.data.bills.filter((b) => b.direction === "out") ?? [];

  return (
    <>
      <PeriodNav period={period} onChange={setChosen} units={["month"]} className="mb-3 sm:w-72 lg:mb-4" />
      <Gate on={[bills, txs, split]} fallback={<Skeleton className="h-[30rem]" />}>
        {view && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
            {split.data ? (
              <Result cells={view.cells} month={month} split={split.data} onEdit={() => salaries.show(true)} />
            ) : (
              <Card>
                <Empty
                  title="Quanto cada um ganha?"
                  action={
                    <Button tone="accent" onClick={() => salaries.show(true)}>
                      <Users className="size-4" /> Informar salários
                    </Button>
                  }
                >
                  Cada um paga as contas da casa na proporção do que ganha: com 15 mil e 5 mil, fica 75% e 25%.
                </Empty>
              </Card>
            )}
            <HouseBills
              cells={view.cells}
              month={month}
              split={split.data ?? null}
              hasBills={out.length > 0}
              onOpen={sheets.openCell}
              onPick={() => picker.show(true)}
            />
          </div>
        )}
      </Gate>
      {sheets.node}
      {salaries.key > 0 && (
        <SalariesSheet
          key={`salaries${salaries.key}`}
          open={salaries.open}
          onClose={salaries.close}
          split={split.data ?? null}
          suggested={monthlyIncome(view?.data.bills ?? [], month)}
        />
      )}
      {picker.key > 0 && (
        <PickerSheet key={`picker${picker.key}`} open={picker.open} onClose={picker.close} bills={out} />
      )}
    </>
  );
}

function Result({
  cells,
  month,
  split,
  onEdit,
}: {
  cells: Cell[];
  month: string;
  split: HouseSplit;
  onEdit: () => void;
}) {
  const share = myShare(split);
  const { rows, sum } = splitCells(cells.filter((c) => c.month === month), share);
  const average = monthlyAverage(cells, share);
  const people = [
    { key: "me", label: "Sai do seu salário", value: sum.mine, share, salary: split.mySalary, color: MINE },
    {
      key: "partner",
      label: `Contribuição de ${split.partnerName}`,
      value: sum.partner,
      share: 1 - share,
      salary: split.partnerSalary,
      color: PARTNER,
    },
  ];
  return (
    <Card
      title={`Divisão de ${monthName(Number(month.slice(5)))}`}
      action={
        <Button tone="soft" size="sm" onClick={onEdit}>
          <Pencil className="size-4" /> Salários
        </Button>
      }
    >
      <BigMoney value={sum.total} className="block text-[38px] leading-tight" />
      <p className="mt-1 text-[14px] text-n-ink-2">
        em {rows.length} {rows.length === 1 ? "conta" : "contas"} da casa
      </p>
      <StackBar parts={people} className="mt-5" />
      <dl className="mt-4 grid grid-cols-2 gap-4">
        {people.map((p) => (
          <div key={p.key} className="min-w-0">
            <dt className="flex items-start gap-1.5 text-[13px] leading-snug text-n-ink-2">
              <span className="mt-[5px] size-2 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="min-w-0 break-words">{p.label}</span>
            </dt>
            <dd>
              <BigMoney value={p.value} className="mt-0.5 block truncate text-[24px]" />
              <span className="block text-[13px] text-n-ink-2">
                {percent(p.share)} das contas. Do salário {p.salary >= p.value ? "sobram" : "faltam"}{" "}
                <Money value={Math.abs(p.salary - p.value)} />
              </span>
            </dd>
          </div>
        ))}
      </dl>
      {rows.length > 0 && (
        <p className="mt-4 rounded-2xl bg-n-mint px-4 py-3 text-[15px]">
          Os dois comprometem a mesma parte do salário:{" "}
          <span className="font-semibold">{percent(sum.total / (split.mySalary + split.partnerSalary))}</span>.
        </p>
      )}
      {average && (
        <p className="mt-3 text-[14px] text-n-ink-2">
          Na média de {month.slice(0, 4)}, são <Money value={average.mine} className="font-semibold text-n-ink" /> seus e{" "}
          <Money value={average.partner} className="font-semibold text-n-ink" /> de {split.partnerName} por mês. Combinar
          esse valor fixo já cobre as contas que só vêm em alguns meses.
        </p>
      )}
    </Card>
  );
}

function HouseBills({
  cells,
  month,
  split,
  hasBills,
  onOpen,
  onPick,
}: {
  cells: Cell[];
  month: string;
  split: HouseSplit | null;
  /** Há contas a pagar no planejamento, da casa ou não. */
  hasBills: boolean;
  onOpen: (c: Cell) => void;
  onPick: () => void;
}) {
  const { rows } = splitCells(cells.filter((c) => c.month === month), split ? myShare(split) : 1);
  const marked = cells.some((c) => c.bill.house);
  if (!marked) {
    return (
      <Card>
        <Empty
          title="Quais contas são da casa?"
          action={
            hasBills ? (
              <Button tone="accent" onClick={onPick}>
                <ListChecks className="size-4" /> Escolher contas
              </Button>
            ) : (
              <NavLink href="/new/planejar/ano" className="font-semibold text-n-accent-ink">
                Montar o ano
              </NavLink>
            )
          }
        >
          {hasBills
            ? "Marque as que os dois pagam. As outras continuam só suas."
            : "Cadastre as contas no Ano e depois marque aqui as que os dois pagam."}
        </Empty>
      </Card>
    );
  }
  return (
    <Card
      title="Contas da casa"
      action={
        <Button tone="soft" size="sm" onClick={onPick}>
          <ListChecks className="size-4" /> Escolher
        </Button>
      }
    >
      {rows.length === 0 ? (
        <p className="text-[14px] text-n-ink-2">
          Nenhuma conta da casa em {monthName(Number(month.slice(5)))} de {month.slice(0, 4)}.
        </p>
      ) : (
        <ul className="divide-y">
          {rows.map(({ cell, mine, partner }) => (
            <li key={cell.bill.id}>
              <Row
                title={cell.bill.name}
                detail={
                  split && (
                    <>
                      Você <Money value={mine} /> · {split.partnerName} <Money value={partner} />
                    </>
                  )
                }
                value={<Money value={cell.value} />}
                onClick={() => onOpen(cell)}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function SalariesSheet({
  open,
  onClose,
  split,
  suggested,
}: {
  open: boolean;
  onClose: () => void;
  split: HouseSplit | null;
  /** Soma das entradas de todo mês, para começar preenchido. */
  suggested: number;
}) {
  const { run, pending } = useSave();
  const [draft, setDraft] = useState<HouseSplit>(
    () => split ?? { mySalary: suggested, partnerName: "", partnerSalary: 0 },
  );
  const patch = (p: Partial<HouseSplit>) => setDraft((d) => ({ ...d, ...p }));
  const name = draft.partnerName.trim();
  const problem = !name
    ? "Diga com quem divide"
    : draft.mySalary <= 0
      ? "Informe o seu salário"
      : draft.partnerSalary <= 0
        ? `Informe o salário de ${name}`
        : null;
  const share = myShare(draft);

  async function save() {
    const saved = await run((qc) => saveHouseSplit(qc, { ...draft, partnerName: name }), {
      invalidate: [keys.houseSplit],
      done: "Salários salvos",
    });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Salários"
      description="Use o que cai na conta por mês, já com os descontos. Bônus e 13º ficam de fora."
      footer={
        <Button size="lg" tone="accent" className="w-full" disabled={!!problem || pending} onClick={save}>
          {problem ?? "Salvar"}
        </Button>
      }
    >
      <div className="space-y-5">
        <Field
          label="Seu salário"
          hint={!split && suggested > 0 && draft.mySalary === suggested ? "Somei as entradas de todo mês do seu planejamento" : undefined}
        >
          {(id) => <MoneyInput id={id} value={draft.mySalary} onValue={(mySalary) => patch({ mySalary })} />}
        </Field>
        <Field label="Com quem divide">
          {(id) => (
            <TextInput
              id={id}
              value={draft.partnerName}
              maxLength={30}
              placeholder="Nome"
              onChange={(e) => patch({ partnerName: e.target.value })}
            />
          )}
        </Field>
        <Field label={name ? `Salário de ${name}` : "Salário dessa pessoa"}>
          {(id) => (
            <MoneyInput id={id} value={draft.partnerSalary} onValue={(partnerSalary) => patch({ partnerSalary })} />
          )}
        </Field>
        <p className={cn("rounded-2xl bg-n-sunk px-4 py-3 text-[15px]", problem && "invisible")}>
          Você paga <span className="font-semibold">{percent(share)}</span> das contas da casa e {name},{" "}
          <span className="font-semibold">{percent(1 - share)}</span>.
        </p>
      </div>
    </Sheet>
  );
}

function PickerSheet({ open, onClose, bills }: { open: boolean; onClose: () => void; bills: Bill[] }) {
  const { run, pending } = useSave();
  const fmt = useFormat();
  const [house, setHouse] = useState<ReadonlySet<number>>(
    () => new Set(bills.filter((b) => b.house).map((b) => b.id)),
  );
  const changed = bills.filter((b) => b.house !== house.has(b.id));

  async function save() {
    const saved = await run(() => toggleHouseBills(changed), {
      invalidate: [keys.bills],
      done: "Contas da casa salvas",
    });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Contas da casa"
      description="Marque as que os dois pagam"
      footer={
        <Button size="lg" tone="accent" className="w-full" disabled={changed.length === 0 || pending} onClick={save}>
          Salvar
        </Button>
      }
    >
      <div className="divide-y">
        {bills.map((b) => (
          <div key={b.id} className="py-1.5">
            <Toggle
              label={b.name}
              hint={`${fmt.brl(b.amount)} ${b.months.length === 0 ? "todo mês" : `em ${b.months.map((m) => monthName(m).slice(0, 3)).join(", ")}`}`}
              checked={house.has(b.id)}
              onChange={(on) =>
                setHouse((prev) => {
                  const next = new Set(prev);
                  if (on) next.add(b.id);
                  else next.delete(b.id);
                  return next;
                })
              }
            />
          </div>
        ))}
      </div>
    </Sheet>
  );
}
