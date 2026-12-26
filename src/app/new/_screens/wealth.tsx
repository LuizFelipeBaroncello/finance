"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Plus, RefreshCw } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { StackBar } from "../_charts/bars";
import { LineChart } from "../_charts/line-chart";
import { TABLES, WEALTH_KEYS, saveCurrentValues, useSave, type RowValues } from "../_data/mutations";
import { useAssets, useWealthHistory, type Assets } from "../_data/queries";
import { HOLDINGS, type Holding, type HoldingKey } from "../_lib/holdings";
import { GROUP_LABEL, positionsOf, replacedIds, type Position } from "../_lib/investments";
import { percent } from "../_lib/money";
import { addDays, dayMonth, daysBetween, monthName, periodOf, periodRange, shiftPeriod } from "../_lib/periods";
import { wealthSummary } from "../_lib/wealth";
import { growthSince, netOf, pointTicks, pointsOf, type Snapshot } from "../_lib/wealth-history";
import { HoldingDetail, HoldingSheet } from "../_ui/holding-sheet";
import { InvestmentSheet } from "../_ui/investment-sheet";
import {
  BigMoney,
  Button,
  Card,
  Field,
  Gate,
  IconButton,
  Money,
  MoneyInput,
  Row,
  Skeleton,
  Tag,
  useFormat,
} from "../_ui/kit";
import { PageHeader, SubTabs } from "../_ui/page";
import { NavLink, useRoute } from "../_ui/router";
import { Sheet, useSheet } from "../_ui/sheet";
import { ValueWithGain } from "../_ui/value-with-gain";
import { WealthHistoryView } from "./wealth-history";
import { InvestmentsView } from "./wealth-investments";

const TABS = [
  { href: "/new/patrimonio", label: "Visão geral" },
  { href: "/new/patrimonio/investimentos", label: "Investimentos" },
  { href: "/new/patrimonio/historico", label: "Histórico" },
];

export default function WealthScreen() {
  const { sub } = useRoute();
  const current = TABS.find((t) => sub && t.href.endsWith(`/${sub}`)) ?? TABS[0];
  return (
    <>
      <PageHeader title="Patrimônio" />
      <SubTabs label="Patrimônio" current={current.href} items={TABS} />
      {sub === "investimentos" ? <InvestmentsView /> : sub === "historico" ? <WealthHistoryView /> : <Overview />}
    </>
  );
}

type Editing = { holding: Holding; row: RowValues | null };

function Overview() {
  const assets = useAssets();
  const history = useWealthHistory();
  const edit = useSheet<Editing>();
  const position = useSheet<number>();
  const update = useSheet();
  return (
    <>
      <Gate on={[assets]} fallback={<Skeleton className="h-[40rem]" />}>
        {assets.data && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-start lg:gap-4">
            <div className="space-y-3 lg:sticky lg:top-5 lg:space-y-4">
              <NetWorth assets={assets.data} history={history.data} onUpdate={() => update.show(true)} />
              <Maturities
                assets={assets.data}
                onManual={(row) => edit.show({ holding: HOLDINGS[0], row })}
                onImported={position.show}
              />
              <NavLink
                href="/new/proximo"
                className="flex min-h-14 items-center justify-between gap-3 rounded-[26px] bg-n-sky px-5 py-3 text-[15px] font-medium"
              >
                Planejar o próximo imóvel ou carro <ArrowRight className="size-5 shrink-0" />
              </NavLink>
            </div>
            <div className="space-y-3 lg:space-y-4">
              {HOLDINGS.map((h) => (
                <Group key={h.key} holding={h} assets={assets.data} onOpen={edit.show} onImported={position.show} />
              ))}
              <Funds assets={assets.data} onImported={position.show} />
            </div>
          </div>
        )}
      </Gate>
      {edit.value && (
        <HoldingSheet
          key={`edit${edit.key}`}
          open={edit.open}
          onClose={edit.close}
          holding={edit.value.holding}
          row={edit.value.row}
        />
      )}
      {position.value !== null && (
        <InvestmentSheet key={`pos${position.key}`} open={position.open} onClose={position.close} id={position.value} />
      )}
      {assets.data && update.key > 0 && (
        <UpdateSheet key={`upd${update.key}`} open={update.open} onClose={update.close} assets={assets.data} />
      )}
    </>
  );
}

/* ── Resumo ─────────────────────────────────────────────────────────────── */

function NetWorth({
  assets,
  history,
  onUpdate,
}: {
  assets: Assets;
  /** Falta enquanto carrega ou se o banco não respondeu. */
  history: Snapshot[] | undefined;
  onUpdate: () => void;
}) {
  const fmt = useFormat();
  const today = todayInAppTz();
  const { total, debts, net, parts } = wealthSummary(assets);
  const before = shiftPeriod(periodOf(today, "month"), -1);
  const month = growthSince(history ?? [], periodRange(before).to);
  const points = pointsOf(history ?? [], addDays(today, -365), today);
  const rent = assets.realEstate
    .filter((r) => !r.is_sold && r.is_rental)
    .reduce((s, r) => s + Number(r.monthly_rental_income ?? 0), 0);
  return (
    <>
      <section className="rounded-[26px] bg-n-night p-5 text-white">
        <p className="text-[15px] text-white/70">Patrimônio líquido</p>
        <BigMoney value={net} className="mt-1 block text-[38px] leading-tight" />
        {month && Math.abs(month.net) >= 0.01 && (
          <p className="text-[15px] text-white/70">
            <strong className="font-semibold text-white">
              {month.net > 0 ? "+" : "−"}
              {fmt.brl(Math.abs(month.net))}
            </strong>{" "}
            desde o fim de {monthName(before.index)}
          </p>
        )}
        <StackBar parts={parts} className="mt-5 h-4" />
        <ul className="mt-3">
          {parts.map((p) => (
            <li key={p.key} className="flex h-10 items-center gap-2.5 text-[15px]">
              <span className="size-2.5 rounded-full" style={{ background: p.color }} />
              <span className="min-w-0 flex-1 truncate">{p.label}</span>
              <Money value={p.value} />
              <span className="w-11 text-right text-white/65">{percent(p.value / total)}</span>
            </li>
          ))}
        </ul>
        {(debts > 0 || rent > 0) && (
          <dl className="mt-3 space-y-1.5 border-t !border-white/15 pt-3 text-[15px]">
            {debts > 0 && (
              <div className="flex justify-between">
                <dt className="text-white/70">Dívidas</dt>
                <dd>
                  −<Money value={debts} />
                </dd>
              </div>
            )}
            {rent > 0 && (
              <div className="flex justify-between">
                <dt className="text-white/70">Aluguéis por mês</dt>
                <dd>
                  <Money value={rent} />
                </dd>
              </div>
            )}
          </dl>
        )}
        <button
          type="button"
          onClick={onUpdate}
          className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-white/12 text-[15px] font-semibold transition hover:bg-white/20 active:scale-[0.98]"
        >
          <RefreshCw className="size-4" /> Atualizar valores
        </button>
      </section>
      {history && (
        <Card
          title="Evolução"
          action={
            <NavLink
              href="/new/patrimonio/historico"
              className="-my-2 -mr-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-[14px] font-medium text-n-ink-2 hover:text-n-ink"
            >
              Histórico <ArrowRight className="size-4" />
            </NavLink>
          }
        >
          {points.length > 1 ? (
            <LineChart
              fit
              height={160}
              summary="Patrimônio líquido nos últimos 12 meses"
              labels={points.map((p) => dayMonth(p.date))}
              ticks={pointTicks(points)}
              series={[
                { name: "Líquido", color: "var(--n-m1)", values: points.map((p) => netOf(p.snapshot)), area: true },
              ]}
            />
          ) : (
            <p className="text-[15px] text-n-ink-2">
              O histórico começou. Cada mudança no patrimônio vira um ponto, e no Histórico dá para lançar datas
              passadas.
            </p>
          )}
        </Card>
      )}
    </>
  );
}

/* ── Vencimentos ────────────────────────────────────────────────────────── */

const WINDOW = 90;

function Maturities({
  assets,
  onManual,
  onImported,
}: {
  assets: Assets;
  onManual: (row: RowValues) => void;
  onImported: (id: number) => void;
}) {
  const today = todayInAppTz();
  const limit = addDays(today, WINDOW);
  const rows = positionsOf(assets)
    .filter((p) => p.dueDate && p.dueDate <= limit)
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
  if (rows.length === 0) return null;
  return (
    <Card title="Vencem em breve">
      <div className="-my-2">
        {rows.map((p) => {
          const days = daysBetween(today, p.dueDate!);
          return (
            <Row
              key={p.key}
              title={p.name}
              detail={
                days < 0
                  ? `Venceu em ${dayMonth(p.dueDate!)}${p.kind === "fixed" ? ", falta marcar o resgate" : ""}`
                  : days === 0
                    ? "Vence hoje"
                    : `Em ${days} ${days === 1 ? "dia" : "dias"}, ${dayMonth(p.dueDate!)}`
              }
              value={<Money value={p.value} />}
              onClick={() => {
                if (p.kind === "investment") return onImported(p.id);
                const row = assets.fixed.find((f) => f.fixed_income_id === p.id);
                if (row) onManual(row as unknown as RowValues);
              }}
            />
          );
        })}
      </div>
    </Card>
  );
}

/* ── Itens ──────────────────────────────────────────────────────────────── */

function ImportedRow({ position, onOpen }: { position: Position; onOpen: (id: number) => void }) {
  return (
    <Row
      title={position.name}
      detail={["Importado", position.detail].filter(Boolean).join(" · ")}
      value={<ValueWithGain position={position} />}
      onClick={() => onOpen(position.id)}
    />
  );
}

function Group({
  holding,
  assets,
  onOpen,
  onImported,
}: {
  holding: Holding;
  assets: Assets;
  onOpen: (e: Editing) => void;
  onImported: (id: number) => void;
}) {
  const [showClosed, setShowClosed] = useState(false);
  const id = TABLES[holding.table];
  const { open, closed, imported, total, swapped } = useMemo(() => {
    const rows = assets[holding.key as HoldingKey] as unknown as RowValues[];
    const isInvestment = holding.key === "fixed" || holding.key === "variable";
    const replaced = isInvestment ? replacedIds(assets)[holding.key as "fixed" | "variable"] : null;
    const isOpen = (r: RowValues) => !r[holding.closedBy];
    const active = rows.filter((r) => isOpen(r) && !replaced?.has(Number(r[id])));
    const positions = isInvestment
      ? positionsOf(assets).filter((p) => p.kind === "investment" && p.group === holding.key)
      : [];
    return {
      open: active,
      imported: positions,
      closed: rows.filter((r) => !isOpen(r)),
      swapped: rows.filter((r) => isOpen(r) && replaced?.has(Number(r[id]))),
      total: active.reduce((s, r) => s + holding.value(r), 0) + positions.reduce((s, p) => s + p.value, 0),
    };
  }, [assets, holding, id]);
  const manual = useMemo(() => new Map(positionsOf(assets).map((p) => [p.key, p])), [assets]);

  const line = (r: RowValues) => {
    const position = manual.get(`${holding.key}:${r[id]}`);
    return (
      <Row
        key={String(r[id])}
        title={holding.key === "variable" ? `${r.ticker} · ${r.name}` : String(r.name)}
        detail={<HoldingDetail text={holding.detail(r)} />}
        value={position ? <ValueWithGain position={position} /> : <Money value={holding.value(r)} />}
        onClick={() => onOpen({ holding, row: r })}
        className={r[holding.closedBy] ? "opacity-60" : undefined}
      />
    );
  };
  const count = open.length + imported.length;
  return (
    <Card className={count + closed.length + swapped.length === 0 ? "py-3.5" : undefined}>
      <div className="flex items-center gap-3">
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{holding.title}</h2>
        {count > 0 && <Money value={total} className="text-[16px] font-semibold" />}
        <IconButton
          label={holding.singular}
          className="-mr-1.5 bg-n-sunk hover:bg-n-line"
          onClick={() => onOpen({ holding, row: null })}
        >
          <Plus className="size-5" />
        </IconButton>
      </div>
      {count > 0 && (
        <div className="mt-2">
          {open.map(line)}
          {imported.map((p) => (
            <ImportedRow key={p.key} position={p} onOpen={onImported} />
          ))}
        </div>
      )}
      {swapped.map((r) => (
        <Row
          key={String(r[id])}
          className="opacity-60"
          title={
            <span className="flex items-center gap-2">
              <span className="truncate">{String(r.name)}</span> <Tag>substituído</Tag>
            </span>
          }
          detail="Conta a posição importada no lugar"
          value={<Money value={holding.value(r)} />}
          onClick={() => onOpen({ holding, row: r })}
        />
      ))}
      {closed.length > 0 && (
        <>
          <Button tone="ghost" size="sm" className="-ml-3 mt-1 h-11" onClick={() => setShowClosed(!showClosed)}>
            {showClosed ? "Esconder" : "Ver"} {closed.length} {holding.closedLabel}
          </Button>
          {showClosed && closed.map(line)}
        </>
      )}
    </Card>
  );
}

function Funds({ assets, onImported }: { assets: Assets; onImported: (id: number) => void }) {
  const list = positionsOf(assets).filter((p) => p.group === "funds");
  if (list.length === 0) return null;
  return (
    <Card
      title={GROUP_LABEL.funds}
      action={<Money value={list.reduce((s, p) => s + p.value, 0)} className="text-[16px] font-semibold" />}
    >
      <div className="-my-2">
        {list.map((p) => (
          <ImportedRow key={p.key} position={p} onOpen={onImported} />
        ))}
      </div>
    </Card>
  );
}

/* ── Atualizar tudo ─────────────────────────────────────────────────────── */

/** Passa pelos itens digitados e grava o valor de hoje de cada um. */
function UpdateSheet({ open, onClose, assets }: { open: boolean; onClose: () => void; assets: Assets }) {
  const { run, pending } = useSave();
  const [values, setValues] = useState<Record<string, number>>({});
  const groups = useMemo(() => {
    const replaced = replacedIds(assets);
    return HOLDINGS.map((h) => {
      const id = TABLES[h.table];
      const gone = h.key === "fixed" || h.key === "variable" ? replaced[h.key] : null;
      return {
        holding: h,
        rows: (assets[h.key] as unknown as RowValues[])
          .filter((r) => !r[h.closedBy] && !gone?.has(Number(r[id])))
          .map((r) => ({
            key: `${h.key}:${r[id]}`,
            id: Number(r[id]),
            name: h.key === "variable" ? `${r.ticker} · ${r.name}` : String(r.name),
            value: h.value(r),
          })),
      };
    }).filter((g) => g.rows.length > 0);
  }, [assets]);

  const changes = groups.flatMap((g) =>
    g.rows
      .filter((r) => values[r.key] !== undefined && values[r.key] !== r.value)
      .map((r) => ({ table: g.holding.table, id: r.id, column: g.holding.current, value: values[r.key] })),
  );

  async function save() {
    const saved = await run((qc) => saveCurrentValues(qc, changes), {
      invalidate: WEALTH_KEYS,
      done: "Valores de hoje registrados",
    });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Quanto vale hoje"
      description="Mude só o que mexeu. O valor anterior fica no histórico."
      footer={
        <Button size="lg" tone="accent" disabled={pending || changes.length === 0} onClick={save}>
          {changes.length === 0 ? "Nada mudou" : `Registrar ${changes.length} ${changes.length === 1 ? "mudança" : "mudanças"}`}
        </Button>
      }
    >
      <div className="space-y-6">
        {groups.length === 0 && (
          <p className="text-[15px] text-n-ink-2">Nada digitado por aqui. As posições importadas se atualizam sozinhas.</p>
        )}
        {groups.map((g) => (
          <section key={g.holding.key} className="space-y-3">
            <h3 className="text-[15px] font-semibold">
              {g.holding.title}
              {g.holding.key === "liabilities" && (
                <span className="font-normal text-n-ink-2"> · quanto falta pagar</span>
              )}
            </h3>
            {g.rows.map((r) => (
              <Field key={r.key} label={r.name}>
                {(id) => (
                  <MoneyInput
                    id={id}
                    value={values[r.key] ?? r.value}
                    onValue={(v) => setValues((all) => ({ ...all, [r.key]: v }))}
                  />
                )}
              </Field>
            ))}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
