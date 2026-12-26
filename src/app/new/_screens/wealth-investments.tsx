"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import { syncInvestments } from "@/app/(app)/accounts/pluggy-actions";
import { todayInAppTz } from "@/lib/dates";
import { LineChart } from "../_charts/line-chart";
import { WEALTH_KEYS, disconnectItem, useSave, type RowValues } from "../_data/mutations";
import {
  keys,
  pluggyItemsQuery,
  useAssets,
  useInvestmentMoves,
  useGrowth,
  useWealthHistory,
  type Assets,
} from "../_data/queries";
import { HOLDINGS, type Holding } from "../_lib/holdings";
import {
  GROUP_LABEL,
  importedDetail,
  positionsOf,
  twinOf,
  yieldOf,
  type InvestmentGroup,
  type Position,
} from "../_lib/investments";
import { percent } from "../_lib/money";
import { addDays, fullDate, monthName, periodOf, periodRange, shiftPeriod } from "../_lib/periods";
import { investmentsOf, pointTicks, pointsOf, type Snapshot } from "../_lib/wealth-history";
import { ConnectSheet } from "../_ui/connect-sheet";
import { HoldingDetail, HoldingSheet } from "../_ui/holding-sheet";
import { InvestmentSheet, moveTitle } from "../_ui/investment-sheet";
import { BigMoney, Button, Card, ConfirmButton, Empty, Gate, Money, Row, Skeleton } from "../_ui/kit";
import { Sheet, useSheet } from "../_ui/sheet";
import { toast } from "../_ui/toast";
import { ValueWithGain } from "../_ui/value-with-gain";

const GROUPS: InvestmentGroup[] = ["fixed", "variable", "funds"];
type Editing = { holding: Holding; row: RowValues | null };

export function InvestmentsView() {
  const assets = useAssets();
  const history = useWealthHistory();
  const manual = useSheet<Editing>();
  const imported = useSheet<number>();
  const connect = useSheet();
  const pick = useSheet();
  const positions = useMemo(() => (assets.data ? positionsOf(assets.data) : []), [assets.data]);

  function openPosition(p: Position) {
    if (p.kind === "investment" || !assets.data) return imported.show(p.id);
    const holding = HOLDINGS.find((h) => h.key === p.kind)!;
    const row =
      p.kind === "fixed"
        ? assets.data.fixed.find((f) => f.fixed_income_id === p.id)
        : assets.data.variable.find((v) => v.variable_income_id === p.id);
    if (row) manual.show({ holding, row: row as unknown as RowValues });
  }

  const add = (
    <Button tone="soft" size="sm" onClick={() => pick.show(true)}>
      <Plus className="size-4" /> Adicionar
    </Button>
  );

  return (
    <>
      <Gate on={[assets]} fallback={<Skeleton className="h-[40rem]" />}>
        {assets.data && positions.length === 0 ? (
          <Card className="mx-auto max-w-xl">
            <Empty
              title="Nenhum investimento ainda"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button tone="accent" onClick={() => connect.show(true)}>
                    Conectar corretora
                  </Button>
                  {add}
                </div>
              }
            >
              Conecte o banco ou a corretora para trazer as posições com o rendimento, ou digite uma a uma.
            </Empty>
          </Card>
        ) : (
          assets.data && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start lg:gap-4">
              <div className="space-y-3 lg:space-y-4">
                <Summary positions={positions} history={history.data ?? []} action={add} />
                <Twins assets={assets.data} onOpen={imported.show} />
                {GROUPS.map((g) => (
                  <GroupCard key={g} group={g} positions={positions} onOpen={openPosition} />
                ))}
              </div>
              <div className="space-y-3 lg:space-y-4">
                <Connections onConnect={() => connect.show(true)} />
                <Moves assets={assets.data} onOpen={imported.show} />
                <Left assets={assets.data} onOpen={imported.show} />
              </div>
            </div>
          )
        )}
      </Gate>
      {manual.value && (
        <HoldingSheet
          key={`m${manual.key}`}
          open={manual.open}
          onClose={manual.close}
          holding={manual.value.holding}
          row={manual.value.row}
        />
      )}
      {imported.value !== null && (
        <InvestmentSheet key={`i${imported.key}`} open={imported.open} onClose={imported.close} id={imported.value} />
      )}
      {connect.key > 0 && <ConnectSheet key={`c${connect.key}`} open={connect.open} onClose={connect.close} />}
      <Sheet open={pick.open} onClose={pick.close} title="Adicionar investimento">
        <div className="-my-2">
          {HOLDINGS.filter((h) => h.key === "fixed" || h.key === "variable").map((h) => (
            <Row
              key={h.key}
              chevron
              title={h.title}
              detail={h.key === "fixed" ? "CDB, Tesouro, LCI, debênture" : "Ação, FII, ETF, cripto"}
              onClick={() => {
                pick.close();
                manual.show({ holding: h, row: null });
              }}
            />
          ))}
          <Row
            chevron
            title="Importar do banco ou da corretora"
            detail="Pelo Pluggy, com rendimento atualizado"
            onClick={() => {
              pick.close();
              connect.show(true);
            }}
          />
        </div>
      </Sheet>
    </>
  );
}

function Summary({
  positions,
  history,
  action,
}: {
  positions: Position[];
  history: Snapshot[];
  action: React.ReactNode;
}) {
  const today = todayInAppTz();
  const total = yieldOf(positions);
  const before = shiftPeriod(periodOf(today, "month"), -1);
  const { split } = useGrowth(history, periodRange(before).to);
  const points = pointsOf(history, addDays(today, -365), today).filter((p) => investmentsOf(p.snapshot) > 0);
  const up = total.gain >= 0;
  return (
    <Card title="Investimentos" action={action}>
      <BigMoney value={total.value} className="block text-[36px] leading-tight" />
      {total.invested > 0 && (
        <p className="text-[15px] text-n-ink-2">
          <strong className={up ? "font-semibold text-n-good" : "font-semibold text-n-warn"}>
            {up ? "Rendeu" : "Perdeu"} <Money value={Math.abs(total.gain)} /> (
            {percent(Math.abs(total.gain) / total.invested)})
          </strong>{" "}
          sobre <Money value={total.invested} /> aplicados
        </p>
      )}
      {split && (Math.abs(split.gain) >= 0.01 || Math.abs(split.added) >= 0.01) && (
        <p className="text-[15px] text-n-ink-2">
          Desde o fim de {monthName(before.index)}: <Money value={split.gain} className="font-medium text-n-ink" /> de
          rendimento e <Money value={split.added} className="font-medium text-n-ink" /> em aportes menos resgates
        </p>
      )}
      {total.unknown > 0 && (
        <p className="mt-1 text-[13px] text-n-ink-2">
          {total.unknown === 1
            ? "1 investimento está sem o valor de hoje ou o aplicado e ficou fora do rendimento"
            : `${total.unknown} investimentos estão sem o valor de hoje ou o aplicado e ficaram fora do rendimento`}
        </p>
      )}
      {points.length > 1 && (
        <div className="mt-5">
          <LineChart
            fit
            height={210}
            summary="Valor dos investimentos e total aplicado nos últimos 12 meses"
            labels={points.map((p) => fullDate(p.date))}
            ticks={pointTicks(points)}
            series={[
              {
                name: "Aplicado",
                color: "var(--n-neutral)",
                values: points.map((p) => p.snapshot.invested),
                muted: true,
              },
              { name: "Valor", color: "var(--n-m1)", values: points.map((p) => investmentsOf(p.snapshot)) },
            ]}
          />
        </div>
      )}
    </Card>
  );
}

function GroupCard({
  group,
  positions,
  onOpen,
}: {
  group: InvestmentGroup;
  positions: Position[];
  onOpen: (p: Position) => void;
}) {
  const list = positions.filter((p) => p.group === group);
  if (list.length === 0) return null;
  const total = yieldOf(list);
  return (
    <Card>
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 className="text-[17px] font-semibold">{GROUP_LABEL[group]}</h2>
        <div className="text-right">
          <Money value={total.value} className="text-[16px] font-semibold" />
          {total.invested > 0 && Math.abs(total.gain) >= 0.01 && (
            <span className={`block text-[13px] ${total.gain > 0 ? "text-n-good" : "text-n-warn"}`}>
              {total.gain > 0 ? "+" : "−"}
              {percent(Math.abs(total.gain) / total.invested)}
            </span>
          )}
        </div>
      </div>
      <ul className="divide-y">
        {list.map((p) => (
          <li key={p.key}>
            <Row
              title={p.name}
              detail={
                <>
                  <HoldingDetail text={p.detail} />
                  {p.monthRate !== null &&
                    ` · ${p.monthRate.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% no mês`}
                </>
              }
              value={<ValueWithGain position={p} />}
              onClick={() => onOpen(p)}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Posições importadas que parecem repetir um cadastro digitado. */
function Twins({ assets, onOpen }: { assets: Assets; onOpen: (id: number) => void }) {
  const list = assets.investments
    .filter(
      (i) => !i.is_closed && !i.is_hidden && !i.replaces_fixed_income_id && !i.replaces_variable_income_id,
    )
    .flatMap((i) => {
      const twin = twinOf(i, assets);
      return twin ? [{ id: i.investment_id, name: i.name, twin: twin.name }] : [];
    });
  if (list.length === 0) return null;
  return (
    <section className="rounded-[26px] bg-n-peach p-5">
      <h2 className="text-[17px] font-semibold">Podem estar contando duas vezes</h2>
      <p className="text-[15px] text-n-ink-2">Vieram do banco e parecem com o que você já tinha digitado.</p>
      <div className="mt-2">
        {list.map((t) => (
          <Row
            key={t.id}
            chevron
            title={t.name}
            detail={`Parece ser ${t.twin}`}
            onClick={() => onOpen(t.id)}
            className="hover:bg-black/5 active:bg-black/5"
          />
        ))}
      </div>
    </section>
  );
}

function Moves({ assets, onOpen }: { assets: Assets; onOpen: (id: number) => void }) {
  const [limit, setLimit] = useState(10);
  const moves = useInvestmentMoves(undefined, limit);
  const names = useMemo(() => new Map(assets.investments.map((i) => [i.investment_id, i.name])), [assets]);
  if (!moves.data?.length) return null;
  return (
    <Card title="Movimentos">
      <ul className="-my-2 divide-y">
        {moves.data.map((m) => (
          <li key={m.pluggy_transaction_id}>
            <Row
              title={names.get(m.investment_id) ?? "Investimento"}
              detail={`${moveTitle(m)} · ${fullDate(m.date)}`}
              value={
                <>
                  {m.amount > 0 && "+"}
                  <Money value={m.amount} />
                </>
              }
              onClick={() => onOpen(m.investment_id)}
            />
          </li>
        ))}
      </ul>
      {moves.data.length === limit && (
        <Button tone="soft" className="mt-3 w-full" onClick={() => setLimit(limit + 40)}>
          Ver mais
        </Button>
      )}
    </Card>
  );
}

/** Importados que não contam: escondidos pela pessoa ou já resgatados. */
function Left({ assets, onOpen }: { assets: Assets; onOpen: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const list = assets.investments.filter((i) => i.is_hidden || i.is_closed);
  if (list.length === 0) return null;
  return (
    <Card title="Fora do patrimônio">
      <Button tone="ghost" size="sm" className="-ml-3 -mt-2 h-11" onClick={() => setOpen(!open)}>
        {open ? "Esconder" : "Ver"} {list.length} {list.length === 1 ? "posição" : "posições"}
      </Button>
      {open &&
        list.map((i) => (
          <Row
            key={i.investment_id}
            className="opacity-60"
            title={i.name}
            detail={i.is_closed ? "Resgatado" : importedDetail(i)}
            value={<Money value={Number(i.balance)} />}
            onClick={() => onOpen(i.investment_id)}
          />
        ))}
    </Card>
  );
}

function Connections({ onConnect }: { onConnect: () => void }) {
  const qc = useQueryClient();
  const items = useQuery(pluggyItemsQuery);
  const { run, pending } = useSave();
  const [busy, setBusy] = useState(false);

  async function sync() {
    setBusy(true);
    try {
      const { positions = 0, foreign = 0, error } = await syncInvestments();
      if (error) throw new Error(error);
      toast(
        positions === 0
          ? "O banco não informou investimentos."
          : `${positions} ${positions === 1 ? "posição atualizada" : "posições atualizadas"}${foreign > 0 ? `. ${foreign} em outra moeda ficaram de fora` : ""}`,
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "O Pluggy não respondeu.", "error");
    } finally {
      setBusy(false);
      for (const queryKey of [...WEALTH_KEYS, keys.pluggyItems, keys.investmentMoves]) {
        void qc.invalidateQueries({ queryKey });
      }
    }
  }

  if (!items.data) return null;
  return (
    <Card
      title="Bancos e corretoras"
      action={
        <Button tone="soft" size="sm" onClick={onConnect}>
          <Plus className="size-4" /> Conectar
        </Button>
      }
    >
      {items.data.length === 0 ? (
        <p className="text-[15px] text-n-ink-2">
          Conecte pelo Pluggy e as posições chegam com o rendimento, atualizadas sozinhas.
        </p>
      ) : (
        <>
          <ul className="-mt-2 divide-y">
            {items.data.map((i) => (
              <li key={i.item_id} className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-medium">{i.name ?? "Banco conectado"}</span>
                  <span className="block text-[13px] text-n-ink-2">
                    {i.investments_synced_at
                      ? `Atualizado em ${new Date(i.investments_synced_at).toLocaleString("pt-BR", {
                          timeZone: "America/Sao_Paulo",
                          dateStyle: "short",
                          timeStyle: "short",
                        })}`
                      : "Investimentos ainda não buscados"}
                  </span>
                </span>
                <ConfirmButton
                  size="sm"
                  confirm="Tirar os investimentos?"
                  disabled={pending || busy}
                  onConfirm={() =>
                    void run(() => disconnectItem(i.item_id), {
                      invalidate: [...WEALTH_KEYS, keys.pluggyItems, keys.investmentMoves],
                      done: "Investimentos removidos. As contas continuam importando.",
                    })
                  }
                >
                  Remover
                </ConfirmButton>
              </li>
            ))}
          </ul>
          <Button tone="soft" className="mt-3 w-full" disabled={busy} onClick={() => void sync()}>
            <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />{" "}
            {busy ? "Buscando…" : "Atualizar investimentos"}
          </Button>
        </>
      )}
    </Card>
  );
}
