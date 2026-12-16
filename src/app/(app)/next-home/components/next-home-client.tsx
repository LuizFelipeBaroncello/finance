"use client"

import * as React from "react"
import { AlertTriangle } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Money } from "@/lib/currency"
import {
  extraCashNeeded,
  evaluate,
  findMaxPrice,
  RULE_LABELS,
  termAlert,
  type Position,
  type RuleId,
} from "@/lib/housing/engine"
import { addMonths, monthKey, summarizeHistory, type HistorySummary } from "@/lib/housing/history"
import { earliestAffordable, project } from "@/lib/housing/projection"
import {
  buildScenario,
  DEFAULT_SETTINGS,
  housingAllocationMonthly,
  salaryGrowthRate,
  toFlows,
  toHistoryOptions,
  type HousingSettings,
} from "@/lib/housing/settings"
import type { NextHomeData } from "../data"
import { fmtMonth, fmtPct, NumberField, Segmented, Toggle } from "./fields"
import { ProjectionChart } from "./projection-chart"
import { RulesTable } from "./rules-table"
import { HistoryPanel, SettingsPanel, SnapshotPanel } from "./settings-panel"

function Stat({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-xl font-semibold tabular-nums text-foreground">{children}</div>
        {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  )
}

const ruleNames = (ids: RuleId[]) => (ids.length ? ids.map((id) => RULE_LABELS[id]).join(" + ") : "—")

function AssumptionsUsed({ s, h, salary }: { s: HousingSettings; h: HistorySummary; salary: number }) {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      <span className="font-medium">Premissas:</span> corretagem {fmtPct(s.brokeragePct)} · ITBI+cartório{" "}
      {fmtPct(s.purchaseCostsPct)} · juros {fmtPct(s.interestMonthly, 2)} a.m. · seguros {fmtPct(s.insuranceMonthly, 3)} a.m. · LTV{" "}
      {fmtPct(s.ltvMax, 0)} · parcela ≤ {fmtPct(s.maxInstallmentGrossPct, 0)} de <Money value={s.grossIncomeMonthly} /> brutos ·
      condomínio+IPTU{" "}
      {s.condoIptuMode === "fixed" ? <Money value={s.condoIptuFixedMonthly} /> : `${fmtPct(s.condoIptuPctAnnual)} a.a. do preço`} ·
      reserva {s.reserveMonths} meses · investido ≥ {fmtPct(s.investedTargetPct, 0)} · quitação até {fmtMonth(s.payoffDeadline.slice(0, 7))} ·
      FGTS {s.useFgts ? "usado" : "não usado"} · salário <Money value={salary} /> + parceira{" "}
      <Money value={s.partnerNetIncomeMonthly} /> · aporte-meta {fmtPct(s.investContributionPct + s.housingContributionPct, 0)} do
      salário = {fmtPct(s.investContributionPct, 0)} investimentos (protegido) + {fmtPct(s.housingContributionPct, 0)} casa (
      <Money value={housingAllocationMonthly(s, salary)} />, no orçamento de moradia) + parceira <Money value={s.partnerContributionMonthly} /> ·
      patrimônio da regra 2 {s.netWorthBasis === "gross" ? "como a planilha (sem dívida)" : "descontando a dívida"}, FGTS conta como investido · gastos sem moradia <Money value={h.nonHousingSpendingMonthly} /> (
      {s.spendingStat === "median" ? "mediana" : "média"}
      {s.ignoreOutliers ? ", sem outliers" : ""}).
    </p>
  )
}

export function NextHomeClient({ data }: { data: NextHomeData }) {
  const [settings, setSettings] = React.useState<HousingSettings>(data.settings)
  const [saved] = React.useState(JSON.stringify(data.settings))
  const [position, setPosition] = React.useState<Position>(data.snapshot ?? data.suggested.position)
  const set = React.useCallback(
    <K extends keyof HousingSettings>(k: K, v: HousingSettings[K]) => setSettings((s) => ({ ...s, [k]: v })),
    []
  )

  const currentMonth = monthKey(data.today)
  const [cy, cm] = [Number(currentMonth.slice(0, 4)), Number(currentMonth.slice(5, 7))]

  const history = React.useMemo(
    () => summarizeHistory(data.transactions, toHistoryOptions(settings, data.today)),
    [data.transactions, data.today, settings]
  )
  const salary = history.salaryMonthlyAvg12

  const scenario = React.useMemo(
    () => buildScenario(settings, position, toFlows(settings, salary, history.nonHousingSpendingMonthly), cy, cm),
    [settings, position, salary, history.nonHousingSpendingMonthly, cy, cm]
  )
  const today = React.useMemo(() => findMaxPrice(scenario), [scenario])
  const alert = React.useMemo(
    () => termAlert(scenario, settings.maxTermMonths, today),
    [scenario, settings.maxTermMonths, today]
  )
  const target = settings.targetPrice
  const targetEval = React.useMemo(() => (target ? evaluate(target, scenario) : null), [target, scenario])
  const targetExtra = React.useMemo(
    () => (target && targetEval && !targetEval.feasible ? extraCashNeeded(target, scenario) : 0),
    [target, targetEval, scenario]
  )
  const ev = today.evaluation

  // ---- Simulação ----
  const [simMode, setSimMode] = React.useState<"date" | "target">("date")
  const [simMonth, setSimMonth] = React.useState(addMonths(currentMonth, 24))
  const deadlineMonth = settings.payoffDeadline.slice(0, 7)
  const horizon = React.useMemo(() => {
    const end = simMode === "date" ? simMonth : deadlineMonth
    const [ey, em] = [Number(end.slice(0, 4)), Number(end.slice(5, 7))]
    return Math.max(0, Math.min(240, (ey - cy) * 12 + (em - cm)))
  }, [simMode, simMonth, deadlineMonth, cy, cm])

  const points = React.useMemo(
    () =>
      project({
        settings,
        startMonth: currentMonth,
        months: horizon,
        position,
        salaryMonthly: salary,
        salaryCagr: history.salaryCagr,
        nonHousingSpendingMonthly: history.nonHousingSpendingMonthly,
        contributionMonthly: history.contributionMonthlyAvg,
        targetPriceToday: target,
      }),
    [settings, currentMonth, horizon, position, salary, history, target]
  )
  const crossing = React.useMemo(() => earliestAffordable(points), [points])
  const endPoint = simMode === "target" && crossing ? crossing : points[points.length - 1]
  const reserveHit = points.find((p) => p.position.liquidReserve >= p.reserveTarget - 1) ?? null

  const assumptionsForTable = {
    reserveMonths: settings.reserveMonths,
    investedTargetPct: settings.investedTargetPct,
    ltvMax: settings.ltvMax,
    maxInstallmentGrossPct: settings.maxInstallmentGrossPct,
  }

  return (
    <Tabs defaultValue="today" className="space-y-4">
      <TabsList>
        <TabsTrigger value="today">Hoje</TabsTrigger>
        <TabsTrigger value="sim">Simulação</TabsTrigger>
        <TabsTrigger value="settings">Premissas e dados</TabsTrigger>
      </TabsList>

      {/* ---------------- HOJE ---------------- */}
      <TabsContent value="today" className="space-y-4">
        {!data.snapshot && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
            Usando a posição sugerida a partir das tabelas de investimentos, imóveis, veículos e passivos. Confira e salve um
            snapshot em “Premissas e dados”.
          </p>
        )}
        {today.none && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
            Nenhum preço cumpre todas as regras hoje. Falham: {ruleNames(today.limiting)}.
          </p>
        )}
        {alert && (
          <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <span>
              A quitação até {fmtMonth(deadlineMonth)} limita o prazo a {scenario.termMonths} meses. Com {alert.bankTermMonths}{" "}
              meses o imóvel máximo seria <Money value={alert.maxPriceWithBankTerm} />.
            </span>
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Imóvel máximo hoje" sub={`regra que trava: ${ruleNames(today.limiting)}`}>
            <Money value={today.maxPrice} />
          </Stat>
          <Stat
            label="Entrada disponível"
            sub={
              <>
                venda <Money value={ev.saleProceeds} /> + FGTS <Money value={ev.fgtsUsed} /> {ev.withdrawal >= 0 ? "+" : "−"} {settings.downPaymentSource === "all" ? "investimentos" : "fundo casa"}{" "}
                <Money value={Math.abs(ev.withdrawal)} />
              </>
            }
          >
            <Money value={ev.downPayment} />
          </Stat>
          <Stat label="Financiamento" sub={`${scenario.termMonths} meses · custos de compra incluídos`}>
            <Money value={ev.financed} />
          </Stat>
          <Stat label="1ª parcela (SAC + seguros)">
            <Money value={Number.isFinite(ev.firstInstallment) ? ev.firstInstallment : 0} />
          </Stat>
          <Stat
            label="Custo mensal da casa"
            sub={
              <>
                parcela + condomínio/IPTU <Money value={ev.condoIptuMonthly} />; orçamento <Money value={ev.housingBudgetMonthly} /> (inclui{" "}
                {fmtPct(settings.housingContributionPct, 0)} casa = <Money value={housingAllocationMonthly(settings, salary)} />)
              </>
            }
          >
            <Money value={ev.housingCostMonthly} />
          </Stat>
          <Stat label="Regra que trava">
            <span className="text-base">{ruleNames(today.limiting)}</span>
          </Stat>
          <Stat label="% investido antes → depois">
            {fmtPct(ev.investedPctBefore)} → {fmtPct(ev.investedPctAfter)}
          </Stat>
          <Stat label="Reserva depois da compra" sub={<>exigido <Money value={ev.reserveRequired} /></>}>
            <Money value={ev.reserveAfter} />
          </Stat>
        </div>

        <RulesTable evaluation={ev} startMonth={currentMonth} assumptions={assumptionsForTable} limiting={today.limiting} />
        <AssumptionsUsed s={settings} h={history} salary={salary} />

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Quanto falta para um imóvel-alvo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <NumberField
              className="max-w-xs"
              label="Preço do imóvel-alvo (R$)"
              value={target}
              onChange={(v) => set("targetPrice", v && v > 0 ? v : null)}
            />
            {target && targetEval && (
              <>
                {targetEval.feasible ? (
                  <p className="text-sm">
                    Cabe hoje. Folga até o máximo: <Money value={today.maxPrice - target} />.
                  </p>
                ) : (
                  <p className="text-sm">
                    Faltam <Money value={target - today.maxPrice} /> de preço. Falham: {ruleNames(targetEval.failing)}.{" "}
                    {targetExtra != null ? (
                      <>
                        Equivale a ter <Money value={targetExtra} /> a mais investidos (na reserva).
                      </>
                    ) : (
                      <>Dinheiro extra sozinho não resolve: as regras de renda travam.</>
                    )}
                  </p>
                )}
                <RulesTable evaluation={targetEval} startMonth={currentMonth} assumptions={assumptionsForTable} />
              </>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      {/* ---------------- SIMULAÇÃO ---------------- */}
      <TabsContent value="sim" className="space-y-4">
        <Card>
          <CardContent className="flex flex-wrap items-end gap-6 pt-6">
            <Segmented
              label="Modo"
              value={simMode}
              options={[
                { value: "date", label: "Escolher data" },
                { value: "target", label: "Data mais cedo para o alvo" },
              ]}
              onChange={setSimMode}
            />
            {simMode === "date" ? (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Data</span>
                <Input
                  type="month"
                  min={addMonths(currentMonth, 1)}
                  max={deadlineMonth}
                  value={simMonth}
                  onChange={(e) => e.target.value && setSimMonth(e.target.value)}
                />
              </label>
            ) : null}
            <NumberField
              className="w-48"
              label="Imóvel-alvo hoje (R$)"
              value={target}
              onChange={(v) => set("targetPrice", v && v > 0 ? v : null)}
            />
            <Segmented
              label="Aporte histórico"
              value={settings.contributionWindowMonths}
              options={[
                { value: 12, label: "12 meses" },
                { value: 24, label: "24 meses" },
              ]}
              onChange={(v) => set("contributionWindowMonths", v)}
            />
            <Toggle
              label="Considerar aumentos"
              checked={settings.considerRaises}
              onChange={(v) => set("considerRaises", v)}
              hint={
                settings.salaryGrowthMode === "fixed"
                  ? `${fmtPct(settings.salaryGrowthAnnual)} a.a. (fixo) · CAGR histórico ${history.salaryCagr != null ? fmtPct(history.salaryCagr) : "—"}`
                  : history.salaryCagr != null
                    ? `CAGR ${fmtPct(history.salaryCagr)} a.a. (${settings.salaryCagrYears} anos)`
                    : "sem histórico"
              }
            />
          </CardContent>
        </Card>

        {simMode === "target" && !target && (
          <p className="text-sm text-muted-foreground">Informe o preço do imóvel-alvo.</p>
        )}
        {simMode === "target" && target && !crossing && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
            O alvo não cabe até {fmtMonth(points[points.length - 1].month)} com estas premissas.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={`Imóvel máximo em ${fmtMonth(endPoint.month)}`} sub={`regra que trava: ${ruleNames(endPoint.limiting)}`}>
            <Money value={endPoint.maxPrice} />
          </Stat>
          <Stat label="Em reais de hoje" sub={`inflação ${fmtPct(settings.inflationAnnual)} a.a.`}>
            <Money value={endPoint.maxPriceReal} />
          </Stat>
          <Stat
            label="Investido projetado (sem FGTS)"
            sub={
              <>
                reserva <Money value={endPoint.position.liquidReserve} /> / meta <Money value={endPoint.reserveTarget} />
                {reserveHit ? ` · atingida em ${fmtMonth(reserveHit.month)}` : " · não atingida"}
              </>
            }
          >
            <Money value={endPoint.position.invested} />
          </Stat>
          <Stat
            label={target ? "Imóvel-alvo nessa data" : "Aporte do mês projetado"}
            sub={
              target && crossing ? (
                <>cabe a partir de {fmtMonth(crossing.month)}</>
              ) : target ? (
                "não cabe no horizonte"
              ) : undefined
            }
          >
            <Money value={target ? endPoint.targetPrice ?? 0 : endPoint.contributionMonthly} />
          </Stat>
        </div>

        <Card>
          <CardContent className="pt-6">
            <ProjectionChart points={points} crossing={crossing} />
          </CardContent>
        </Card>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            Regras em {fmtMonth(endPoint.month)} {endPoint.targetEvaluation ? "(para o imóvel-alvo)" : "(no imóvel máximo)"}
          </h3>
          <RulesTable
            evaluation={endPoint.targetEvaluation ?? endPoint.maxEvaluation}
            startMonth={endPoint.month}
            assumptions={assumptionsForTable}
            limiting={endPoint.targetEvaluation ? [] : endPoint.limiting}
          />
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium">Projeção:</span> aporte base <Money value={history.contributionMonthlyAvg} />/mês (
          {settings.contributionWindowMonths}m) + aumento de salário − aumento de gastos + aporte da parceira; salário{" "}
          {salaryGrowthRate(settings, history.salaryCagr) > 0
            ? `cresce ${fmtPct(salaryGrowthRate(settings, history.salaryCagr))} a.a. (${settings.salaryGrowthMode === "fixed" ? "fixo" : "CAGR histórico"})`
            : "fixo"}
          ; {fmtPct(settings.housingContributionPct, 0)} do salário vai para o fundo casa; gastos
          sem moradia crescem {fmtPct(settings.inflationAnnual)} a.a.; investimentos rendem{" "}
          {fmtPct(settings.investmentReturnAnnual)} a.a.; aportes enchem primeiro a reserva até {settings.reserveMonths} meses × (gastos +
          orçamento de moradia); imóvel atual{" "}
          {fmtPct(settings.currentHomeAppreciationAnnual)} a.a.; alvo {fmtPct(settings.targetHomeAppreciationAnnual)} a.a.; FGTS{" "}
          {fmtPct(settings.fgtsReturnAnnual)} a.a. + {fmtPct(settings.fgtsDepositPctGross, 0)} da renda bruta; dívida atual cai{" "}
          <Money value={settings.currentDebtAmortizationMonthly} />/mês; prazo do financiamento encolhe até{" "}
          {fmtMonth(deadlineMonth)}.
        </p>
        <AssumptionsUsed s={settings} h={history} salary={salary} />
      </TabsContent>

      {/* ---------------- PREMISSAS ---------------- */}
      <TabsContent value="settings" className="space-y-4">
        <SnapshotPanel
          today={data.today}
          position={position}
          setPosition={setPosition}
          saved={data.snapshot}
          snapshots={data.snapshots}
          suggested={data.suggested}
        />
        <HistoryPanel history={history} />
        <SettingsPanel
          settings={settings}
          set={set}
          onReset={() => setSettings({ ...DEFAULT_SETTINGS, targetPrice: settings.targetPrice })}
          dirty={JSON.stringify(settings) !== saved}
          categories={data.categories}
        />
      </TabsContent>
    </Tabs>
  )
}
