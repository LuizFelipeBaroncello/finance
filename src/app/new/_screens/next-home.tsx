"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { evaluate, extraCashNeeded, findMaxPrice, type Evaluation } from "@/lib/housing/engine";
import { summarizeHistory, type HistorySummary } from "@/lib/housing/history";
import { earliestAffordable, project, type ProjectionPoint } from "@/lib/housing/projection";
import { buildScenario, toFlows, toHistoryOptions, type HousingSettings } from "@/lib/housing/settings";
import { StackBar, type Part } from "../_charts/bars";
import { LineChart } from "../_charts/line-chart";
import { saveHousingPosition, saveHousingSettings, useSave } from "../_data/mutations";
import {
  keys,
  useAssets,
  useHousing,
  useLookups,
  useTransactions,
  type Assets,
} from "../_data/queries";
import { percent } from "../_lib/money";
import {
  levers,
  limitText,
  positionChanged,
  positionFromWealth,
  ruleNumbers,
  toHistoryTxs,
  type HomePosition,
} from "../_lib/next-home";
import { fullDate, monthName } from "../_lib/periods";
import type { Category } from "../_lib/types";
import { WEALTH_COLORS } from "../_lib/wealth";
import { AssumptionsCard, type AssumptionGroup } from "../_ui/assumptions";
import { BigMoney, Button, Card, Field, Gate, Money, MoneyInput, Skeleton, useFormat } from "../_ui/kit";
import { Sheet, useSheet } from "../_ui/sheet";

const HORIZON = 120;
const monthText = (ym: string) => `${monthName(Number(ym.slice(5, 7)))} de ${ym.slice(0, 4)}`;
const rate = (value: number, digits = 2) =>
  `${(value * 100).toLocaleString("pt-BR", { maximumFractionDigits: digits })}%`;

export function HomeView() {
  const today = todayInAppTz();
  const housing = useHousing();
  const assets = useAssets();
  const lookups = useLookups();
  // O motor compara o salário de hoje com o de alguns anos atrás.
  const years = Math.max(3, (housing.data?.settings.salaryCagrYears ?? 3) + 1);
  const txs = useTransactions({ from: `${Number(today.slice(0, 4)) - years}-01-01`, to: today });

  const history = useMemo(() => {
    if (!housing.data) return null;
    return summarizeHistory(
      toHistoryTxs(txs.txs, lookups.categories),
      toHistoryOptions(housing.data.settings, today),
    );
  }, [housing.data, txs.txs, lookups.categories, today]);

  return (
    <Gate on={[housing, assets, txs]} fallback={<Skeleton className="h-[40rem]" />}>
      {housing.data && assets.data && history && (
        <Planner
          key={housing.data.saved?.date ?? "live"}
          today={today}
          settings={housing.data.settings}
          saved={housing.data.saved}
          assets={assets.data}
          history={history}
          categories={lookups.categories}
        />
      )}
    </Gate>
  );
}

type Saved = { date: string; position: HomePosition } | null;

function Planner({
  today,
  settings,
  saved,
  assets,
  history,
  categories,
}: {
  today: string;
  settings: HousingSettings;
  saved: Saved;
  assets: Assets;
  history: HistorySummary;
  categories: Category[];
}) {
  const [price, setPrice] = useState(settings.targetPrice ?? 0);
  const target = useDeferredValue(price);
  const { run } = useSave();
  const live = useMemo(
    () => positionFromWealth(assets, saved?.position.houseFund ?? 0, saved?.position.liquidReserve),
    [assets, saved],
  );
  const position = saved?.position ?? live;
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const salary = history.salaryMonthlyAvg12;
  const spending = history.nonHousingSpendingMonthly;

  const scenario = useMemo(
    () => buildScenario(settings, position, toFlows(settings, salary, spending), year, month),
    [settings, position, salary, spending, year, month],
  );
  const max = useMemo(() => findMaxPrice(scenario), [scenario]);
  const help = useMemo(
    () => levers({ settings, position, salary, spending, year, month }, max.maxPrice).slice(0, 5),
    [settings, position, salary, spending, year, month, max],
  );
  const points = useMemo(
    () =>
      project({
        settings,
        startMonth: today.slice(0, 7),
        months: HORIZON,
        position,
        salaryMonthly: salary,
        salaryCagr: history.salaryCagr,
        nonHousingSpendingMonthly: spending,
        contributionMonthly: history.contributionMonthlyAvg,
        targetPriceToday: target > 0 ? target : null,
      }),
    [settings, today, position, salary, spending, history, target],
  );
  const wanted = useMemo(() => (target > 0 ? evaluate(target, scenario) : null), [target, scenario]);

  function saveTarget() {
    if (price === (settings.targetPrice ?? 0)) return;
    void run((qc) => saveHousingSettings(qc, { ...settings, targetPrice: price || null }), {
      invalidate: [keys.housing],
    });
  }

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-4">
      <div className="space-y-3 lg:space-y-4">
        <Hero max={max.maxPrice} none={max.none} limiting={limitText(max.limiting)} ev={max.evaluation} settings={settings} />
        <Card title="O imóvel que você quer">
          <Field label="Preço hoje">
            {(id) => (
              <MoneyInput
                id={id}
                value={price}
                placeholder="Quanto custa"
                onValue={setPrice}
                onBlur={saveTarget}
              />
            )}
          </Field>
          {wanted && (
            <Verdict
              ev={wanted}
              max={max.maxPrice}
              points={points}
              extra={wanted.feasible ? 0 : extraCashNeeded(target, scenario)}
            />
          )}
          <Checks ev={wanted ?? max.evaluation} settings={settings} forMax={!wanted} />
        </Card>
        <Timeline points={points} hasTarget={target > 0} />
      </div>
      <div className="space-y-3 lg:space-y-4">
        {help.length > 0 && (
          <Card title="O que mais ajuda">
            <p className="-mt-2 mb-2 text-[15px] text-n-ink-2">Quanto cada mudança aumenta o que cabe hoje</p>
            <ul className="-mb-2 divide-y">
              {help.map((l) => (
                <li key={l.key} className="flex min-h-13 items-center justify-between gap-4 py-2 text-[16px]">
                  <span>{l.label}</span>
                  <span className="shrink-0 font-semibold text-n-good">
                    +<Money value={l.gain} />
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Resources
          key={saved?.date ?? "live"}
          today={today}
          saved={saved}
          position={position}
          live={live}
        />
        <Statement history={history} />
        <AssumptionsCard
          title="Regras e premissas"
          groups={groupsOf(settings, categories)}
          values={settings}
          save={(qc, next) => saveHousingSettings(qc, { ...next, targetPrice: price || null })}
          invalidate={[keys.housing]}
        />
      </div>
    </div>
  );
}

/* ── Quanto cabe ────────────────────────────────────────────────────────── */

function Hero({
  max,
  none,
  limiting,
  ev,
  settings,
}: {
  max: number;
  none: boolean;
  limiting: string;
  ev: Evaluation;
  settings: HousingSettings;
}) {
  const parts: Part[] = [
    { key: "sale", label: "Venda do imóvel atual", value: ev.saleProceeds, color: WEALTH_COLORS.realEstate },
    { key: "fgts", label: "FGTS", value: ev.fgtsUsed, color: WEALTH_COLORS.vehicles },
    {
      key: "fund",
      label: settings.downPaymentSource === "all" ? "Investimentos" : "Fundo casa",
      value: ev.withdrawal,
      color: WEALTH_COLORS.fixed,
    },
    { key: "bank", label: "Financiamento", value: ev.financed, color: WEALTH_COLORS.funds },
  ].filter((p) => p.value > 1);
  return (
    <section className="rounded-[26px] bg-n-night p-5 text-white">
      <p className="text-[15px] text-white/70">
        {none ? "Hoje nenhum preço cabe nas suas regras" : "Hoje cabe um imóvel de até"}
      </p>
      <BigMoney value={max} className="mt-1 block text-[38px] leading-tight" />
      {limiting && (
        <p className="text-[15px] text-white/70">
          O que segura é <strong className="font-semibold text-white">{limiting}</strong>
        </p>
      )}
      {!none && (
        <>
          <StackBar parts={parts} className="mt-5 h-4" />
          <ul className="mt-3">
            {parts.map((p) => (
              <li key={p.key} className="flex h-10 items-center gap-2.5 text-[15px]">
                <span className="size-2.5 rounded-full" style={{ background: p.color }} />
                <span className="min-w-0 flex-1 truncate">{p.label}</span>
                <Money value={p.value} />
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid grid-cols-2 gap-2 border-t !border-white/15 pt-4">
            <HeroFact label="Primeira parcela" value={ev.firstInstallment} />
            <HeroFact label="Casa por mês, com condomínio e IPTU" value={ev.housingCostMonthly} />
            <HeroFact label="ITBI e cartório" value={ev.purchaseCosts} />
            {ev.withdrawal < -1 ? (
              <HeroFact label="Da venda, volta para os investimentos" value={-ev.withdrawal} />
            ) : (
              <HeroFact label="Reserva depois da compra" value={ev.reserveAfter} />
            )}
          </dl>
        </>
      )}
    </section>
  );
}

function HeroFact({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-col justify-between">
      <dt className="text-[13px] leading-snug text-white/65">{label}</dt>
      <dd className="text-[17px] font-semibold">
        <Money value={Number.isFinite(value) ? value : 0} />
      </dd>
    </div>
  );
}

/* ── O imóvel desejado ──────────────────────────────────────────────────── */

function Verdict({
  ev,
  max,
  points,
  extra,
}: {
  ev: Evaluation;
  max: number;
  points: ProjectionPoint[];
  extra: number | null;
}) {
  if (ev.feasible) {
    return (
      <div className="mt-4 rounded-3xl bg-n-mint p-4">
        <p className="text-[17px] font-semibold">Cabe hoje</p>
        <p className="text-[15px] text-n-ink-2">
          Com folga de <Money value={max - ev.price} className="font-medium text-n-ink" /> no preço
        </p>
      </div>
    );
  }
  const when = earliestAffordable(points);
  return (
    <div className="mt-4 rounded-3xl bg-n-peach p-4">
      <p className="text-[17px] font-semibold">
        {when ? `Deve caber em ${monthText(when.month)}` : "Não cabe nos próximos 10 anos"}
      </p>
      <p className="text-[15px] text-n-ink-2">
        {extra === null ? (
          `Só juntar dinheiro não resolve. O que segura é ${limitText(ev.failing)}`
        ) : (
          <>
            Caberia hoje com <Money value={extra} className="font-medium text-n-ink" /> a mais guardados
          </>
        )}
      </p>
      {when?.targetPrice && (
        <p className="text-[15px] text-n-ink-2">
          Até lá o preço deve ir para <Money value={when.targetPrice} className="font-medium text-n-ink" />
        </p>
      )}
    </div>
  );
}

function Checks({ ev, settings, forMax }: { ev: Evaluation; settings: HousingSettings; forMax: boolean }) {
  const fmt = useFormat();
  return (
    <section className="mt-5">
      <h3 className="text-[15px] font-semibold">
        {forMax ? "Suas regras no preço máximo" : "Suas regras para este imóvel"}
      </h3>
      <ul className="divide-y">
        {ev.rules.map((r) => {
          const n = ruleNumbers(r, ev, settings);
          const text = (v: number) => (n.kind === "money" ? fmt.brl(v) : n.kind === "ratio" ? percent(v) : `${v} meses`);
          const detail =
            r.id === "r3_term"
              ? ev.financed <= 0
                ? "Sem financiamento"
                : ev.termMonths > 0
                  ? `Em ${ev.termMonths} meses, até ${monthText(settings.payoffDeadline)}`
                  : "O prazo para quitar já passou"
              : `${text(n.have)}, ${n.atMost ? "limite" : "mínimo"} de ${text(n.limit)}`;
          const Icon = r.ok ? Check : X;
          return (
            <li key={r.id} className="flex min-h-14 items-center gap-3 py-2">
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-full ${r.ok ? "bg-n-mint text-n-good" : "bg-n-bad-soft text-n-bad"}`}
              >
                <Icon className="size-4" strokeWidth={2.6} aria-label={r.ok ? "Cumpre" : "Não cumpre"} />
              </span>
              <span className="min-w-0">
                <span className="block text-[16px] font-medium leading-snug">{n.title}</span>
                <span className="block text-[13px] text-n-ink-2">{detail}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Timeline({ points, hasTarget }: { points: ProjectionPoint[]; hasTarget: boolean }) {
  const last = points[points.length - 1];
  const every = Math.round(points.length / 5);
  return (
    <Card title="Nos próximos 10 anos">
      <p className="-mt-2 mb-4 text-[15px] text-n-ink-2">
        No ritmo de hoje, em {last.month.slice(0, 4)} cabe até{" "}
        <Money value={last.maxPrice} className="font-medium text-n-ink" />, que valem{" "}
        <Money value={last.maxPriceReal} className="font-medium text-n-ink" /> em dinheiro de agora
      </p>
      <LineChart
        height={220}
        summary="Preço máximo que cabe a cada mês e preço do imóvel desejado"
        labels={points.map((p) => monthText(p.month))}
        ticks={[0, 1, 2, 3, 4, 5]
          .map((i) => Math.min(i * every, points.length - 1))
          .map((at) => ({ at, label: points[at].month.slice(0, 4) }))}
        series={[
          { name: "Cabe até", color: "var(--n-m1)", values: points.map((p) => p.maxPrice) },
          ...(hasTarget
            ? [{ name: "O que você quer", color: "var(--n-m2)", values: points.map((p) => p.targetPrice ?? 0) }]
            : []),
        ]}
      />
    </Card>
  );
}

/* ── Posição e extrato ──────────────────────────────────────────────────── */

const POSITION: { key: keyof HomePosition; label: string; hint?: string }[] = [
  { key: "houseFund", label: "Fundo casa", hint: "A parte do investido que você separou para a entrada" },
  { key: "invested", label: "Outros investimentos", hint: "Sem o fundo casa e sem o FGTS" },
  { key: "liquidReserve", label: "Desses, reserva de emergência" },
  { key: "fgtsBalance", label: "FGTS" },
  { key: "currentHomeValue", label: "Imóvel atual" },
  { key: "currentHomeDebt", label: "Dívida do imóvel atual" },
  { key: "carValue", label: "Carro" },
];

function Resources({
  today,
  saved,
  position,
  live,
}: {
  today: string;
  saved: Saved;
  position: HomePosition;
  live: HomePosition;
}) {
  const edit = useSheet();
  const { run, pending } = useSave();
  const changed = saved !== null && positionChanged(saved.position, live);
  return (
    <Card
      title="Com o que você conta"
      action={
        <Button tone="soft" size="sm" onClick={() => edit.show(true)}>
          Editar
        </Button>
      }
    >
      <p className="-mt-3 text-[13px] text-n-ink-2">
        {saved ? `Valores de ${fullDate(saved.date)}` : "Direto do seu patrimônio de hoje"}
      </p>
      {changed && (
        <div className="mt-3 rounded-3xl bg-n-sky p-4">
          <p className="text-[15px]">Seu patrimônio mudou desde então.</p>
          <Button
            size="sm"
            className="mt-3"
            disabled={pending}
            onClick={() =>
              void run((qc) => saveHousingPosition(qc, today, live), {
                invalidate: [keys.housing],
                done: "Contas refeitas com o patrimônio de hoje",
              })
            }
          >
            Usar os valores de hoje
          </Button>
        </div>
      )}
      <dl className="mt-2 divide-y text-[16px]">
        {POSITION.filter((p) => position[p.key] > 0 || p.key === "houseFund").map((p) => (
          <div key={p.key} className="flex min-h-12 items-center justify-between gap-3">
            <dt className="text-n-ink-2">{p.label}</dt>
            <dd className="font-medium">
              <Money value={p.key === "currentHomeDebt" ? -position[p.key] : position[p.key]} />
            </dd>
          </div>
        ))}
      </dl>
      {edit.key > 0 && (
        <PositionSheet key={edit.key} open={edit.open} onClose={edit.close} today={today} position={position} />
      )}
    </Card>
  );
}

function PositionSheet({
  open,
  onClose,
  today,
  position,
}: {
  open: boolean;
  onClose: () => void;
  today: string;
  position: HomePosition;
}) {
  const [draft, setDraft] = useState(position);
  const { run, pending } = useSave();
  const problem = draft.liquidReserve > draft.invested ? "A reserva passa dos investimentos" : null;
  async function save() {
    const saved = await run((qc) => saveHousingPosition(qc, today, draft), {
      invalidate: [keys.housing],
      done: "Contas refeitas",
    });
    if (saved) onClose();
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Com o que você conta"
      description="Muda só esta simulação, não o seu patrimônio."
      footer={
        <Button size="lg" tone="accent" disabled={!!problem || pending} onClick={() => void save()}>
          {problem ?? "Salvar"}
        </Button>
      }
    >
      <div className="space-y-5">
        {POSITION.map((p) => (
          <Field key={p.key} label={p.label} hint={p.hint}>
            {(id) => (
              <MoneyInput id={id} value={draft[p.key]} onValue={(v) => setDraft({ ...draft, [p.key]: v })} />
            )}
          </Field>
        ))}
      </div>
    </Sheet>
  );
}

function Statement({ history }: { history: HistorySummary }) {
  const rows = [
    { label: "Salário", value: history.salaryMonthlyAvg12 },
    { label: "Gastos sem moradia", value: history.nonHousingSpendingMonthly },
    { label: "Moradia hoje", value: history.housingSpendingMonthly },
    { label: "Sobra", value: history.contributionMonthlyAvg },
  ];
  return (
    <Card title="Do seu extrato">
      <p className="-mt-3 text-[13px] text-n-ink-2">Por mês, na média dos últimos 12 meses</p>
      <dl className="mt-2 divide-y text-[16px]">
        {rows.map((r) => (
          <div key={r.label} className="flex min-h-12 items-center justify-between gap-3">
            <dt className="text-n-ink-2">{r.label}</dt>
            <dd className="font-medium">
              <Money value={r.value} />
            </dd>
          </div>
        ))}
      </dl>
      {history.outliers.length > 0 && (
        <p className="mt-2 text-[13px] text-n-ink-2">
          {history.outliers.length} {history.outliers.length === 1 ? "gasto atípico ficou" : "gastos atípicos ficaram"} fora
          da média
        </p>
      )}
    </Card>
  );
}

/* ── Premissas ──────────────────────────────────────────────────────────── */

function groupsOf(s: HousingSettings, categories: Category[]): AssumptionGroup<HousingSettings>[] {
  return [
    {
      key: "rules",
      title: "Suas regras",
      summary: `Reserva de ${s.reserveMonths} meses, ${percent(s.investedTargetPct)} investido`,
      fields: [
        { key: "investContributionPct", label: "Do salário, para investir", kind: "percent", half: true, hint: "Este valor não pode cair" },
        { key: "housingContributionPct", label: "Do salário, para a casa", kind: "percent", half: true },
        { key: "reserveMonths", label: "Reserva de emergência", kind: "number", suffix: "meses", half: true },
        { key: "investedTargetPct", label: "Mínimo investido", kind: "percent", half: true, hint: "Parte do patrimônio" },
        {
          key: "netWorthBasis",
          label: "Patrimônio dessa conta",
          kind: "select",
          options: [
            { value: "gross", label: "Sem descontar o financiamento" },
            { value: "net", label: "Descontando o financiamento" },
          ],
        },
        {
          key: "downPaymentSource",
          label: "De onde sai a entrada, além da venda",
          kind: "select",
          options: [
            { value: "house_fund", label: "Só do fundo casa" },
            { value: "all", label: "De qualquer investimento" },
          ],
        },
        { key: "useFgts", label: "Usar o FGTS na entrada", kind: "toggle" },
      ],
    },
    {
      key: "loan",
      title: "Financiamento",
      summary: `${rate(s.interestMonthly)} ao mês, quitar até ${s.payoffDeadline.slice(0, 4)}`,
      fields: [
        { key: "interestMonthly", label: "Juros ao mês", kind: "percent", half: true },
        { key: "insuranceMonthly", label: "Seguros ao mês", kind: "percent", half: true },
        { key: "payoffDeadline", label: "Quitar até", kind: "date", half: true },
        { key: "maxTermMonths", label: "Prazo máximo", kind: "number", suffix: "meses", half: true },
        { key: "ltvMax", label: "O banco financia até", kind: "percent", half: true, hint: "Do preço" },
        { key: "maxInstallmentGrossPct", label: "Parcela de até", kind: "percent", half: true, hint: "Da renda bruta" },
      ],
    },
    {
      key: "income",
      title: "Renda",
      summary: s.considerRaises
        ? `Com aumentos ${s.salaryGrowthMode === "fixed" ? `de ${rate(s.salaryGrowthAnnual, 1)} ao ano` : "no ritmo do histórico"}`
        : "Sem contar aumentos",
      fields: [
        { key: "grossIncomeMonthly", label: "Renda bruta por mês", kind: "money", hint: "Somando quem compra junto" },
        { key: "partnerNetIncomeMonthly", label: "Renda líquida de quem compra junto", kind: "money" },
        { key: "partnerContributionMonthly", label: "Dessa renda, quanto é investido", kind: "money" },
        { key: "considerRaises", label: "Contar com aumentos de salário", kind: "toggle" },
        {
          key: "salaryGrowthMode",
          label: "Aumento",
          kind: "select",
          half: true,
          showIf: (d) => d.considerRaises,
          options: [
            { value: "fixed", label: "Fixo" },
            { value: "cagr", label: "Do histórico" },
          ],
        },
        { key: "salaryGrowthAnnual", label: "Por ano", kind: "percent", half: true, showIf: (d) => d.considerRaises && d.salaryGrowthMode === "fixed" },
        { key: "salaryCagrYears", label: "Últimos", kind: "number", suffix: "anos", half: true, showIf: (d) => d.considerRaises && d.salaryGrowthMode === "cagr" },
      ],
    },
    {
      key: "costs",
      title: "Compra, venda e condomínio",
      summary: `${rate(s.purchaseCostsPct, 1)} na compra, ${rate(s.brokeragePct, 1)} na venda`,
      fields: [
        { key: "purchaseCostsPct", label: "ITBI e cartório", kind: "percent", half: true },
        { key: "brokeragePct", label: "Corretagem na venda", kind: "percent", half: true },
        {
          key: "condoIptuMode",
          label: "Condomínio e IPTU",
          kind: "select",
          options: [
            { value: "fixed", label: "Valor fixo por mês" },
            { value: "pct", label: "Proporcional ao preço" },
          ],
        },
        { key: "condoIptuFixedMonthly", label: "Por mês", kind: "money", showIf: (d) => d.condoIptuMode === "fixed" },
        { key: "condoIptuPctAnnual", label: "Do preço, por ano", kind: "percent", showIf: (d) => d.condoIptuMode === "pct" },
      ],
    },
    {
      key: "future",
      title: "Próximos anos",
      summary: `Investimentos a ${rate(s.investmentReturnAnnual, 1)}, imóvel a ${rate(s.targetHomeAppreciationAnnual, 1)} ao ano`,
      fields: [
        { key: "investmentReturnAnnual", label: "Investimentos rendem", kind: "percent", half: true, hint: "Ao ano" },
        { key: "inflationAnnual", label: "Inflação", kind: "percent", half: true, hint: "Ao ano" },
        { key: "targetHomeAppreciationAnnual", label: "Imóvel desejado sobe", kind: "percent", half: true, hint: "Ao ano" },
        { key: "currentHomeAppreciationAnnual", label: "Imóvel atual sobe", kind: "percent", half: true, hint: "Ao ano" },
        { key: "carDepreciationAnnual", label: "Carro desvaloriza", kind: "percent", half: true, hint: "Ao ano" },
        { key: "fgtsReturnAnnual", label: "FGTS rende", kind: "percent", half: true, hint: "Ao ano" },
        { key: "fgtsDepositPctGross", label: "Depósito do FGTS", kind: "percent", half: true, hint: "Da renda bruta" },
        { key: "currentDebtAmortizationMonthly", label: "Dívida atual cai por mês", kind: "money", half: true },
      ],
    },
    {
      key: "statement",
      title: "Como ler o extrato",
      summary: `${s.spendingStat === "median" ? "Mediana" : "Média"} dos gastos${s.ignoreOutliers ? ", sem os atípicos" : ""}`,
      fields: [
        {
          key: "spendingStat",
          label: "Gasto do mês",
          kind: "select",
          half: true,
          options: [
            { value: "mean", label: "Média" },
            { value: "median", label: "Mediana" },
          ],
        },
        {
          key: "contributionWindowMonths",
          label: "Sobra, na média de",
          kind: "select",
          half: true,
          options: [
            { value: "12", label: "12 meses" },
            { value: "24", label: "24 meses" },
          ],
        },
        { key: "ignoreOutliers", label: "Deixar gastos atípicos de fora", kind: "toggle" },
        {
          key: "outlierRule",
          label: "O que é atípico",
          kind: "select",
          showIf: (d) => d.ignoreOutliers,
          options: [
            { value: "transaction", label: "Um gasto muito alto" },
            { value: "month", label: "Um mês muito acima do normal" },
          ],
        },
        { key: "outlierTxThreshold", label: "Gasto a partir de", kind: "money", showIf: (d) => d.ignoreOutliers && d.outlierRule === "transaction" },
        { key: "outlierMonthFactor", label: "Acima do mês normal", kind: "number", suffix: "vezes", showIf: (d) => d.ignoreOutliers && d.outlierRule === "month" },
        {
          key: "housingCategoryIds",
          label: "Categorias de moradia, que somem com a mudança",
          kind: "categories",
          options: categories.filter((c) => c.type === "debit").map((c) => ({ value: String(c.id), label: c.name })),
        },
      ],
    },
  ];
}
