"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Money } from "@/lib/currency"
import type { Position } from "@/lib/housing/engine"
import type { HistorySummary } from "@/lib/housing/history"
import { DEFAULT_SETTINGS, type HousingSettings } from "@/lib/housing/settings"
import { saveHousingSettings, saveHousingSnapshot } from "../actions"
import type { SnapshotData, SuggestedPosition } from "../data"
import { fmtMonth, fmtPct, NumberField, PercentField, Segmented, Toggle } from "./fields"

type Set = <K extends keyof HousingSettings>(k: K, v: HousingSettings[K]) => void

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 lg:grid-cols-3">{children}</CardContent>
    </Card>
  )
}

export function SettingsPanel({
  settings,
  set,
  onReset,
  dirty,
  categories,
}: {
  settings: HousingSettings
  set: Set
  onReset: () => void
  dirty: boolean
  categories: { category_id: number; category_name: string }[]
}) {
  const [pending, start] = React.useTransition()
  const [msg, setMsg] = React.useState<string | null>(null)
  const s = settings
  const save = () =>
    start(async () => {
      const r = await saveHousingSettings(s)
      setMsg(r?.error ? `Erro: ${r.error}` : "Premissas salvas.")
    })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={save} disabled={pending}>
          {pending ? "Salvando…" : "Salvar premissas"}
        </Button>
        <Button variant="outline" onClick={onReset}>
          Restaurar padrões
        </Button>
        {dirty && <span className="text-xs text-amber-600">Alterações não salvas (já aplicadas nos cálculos)</span>}
        {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      </div>

      <Group title="Renda">
        <NumberField label="Renda bruta mensal (R$)" value={s.grossIncomeMonthly} onChange={(v) => set("grossIncomeMonthly", v ?? 0)} hint="Base do limite do banco" />
        <NumberField label="Renda líquida da parceira (R$/mês)" value={s.partnerNetIncomeMonthly} onChange={(v) => set("partnerNetIncomeMonthly", v ?? 0)} />
        <NumberField label="Aporte da parceira (R$/mês)" value={s.partnerContributionMonthly} onChange={(v) => set("partnerContributionMonthly", v ?? 0)} />
        <PercentField
          label="Aporte para investimentos (% do meu salário)"
          value={s.investContributionPct}
          onChange={(v) => set("investContributionPct", v)}
          hint="Protegido pela regra 1"
        />
        <PercentField
          label="Destino casa (% do meu salário)"
          value={s.housingContributionPct}
          onChange={(v) => set("housingContributionPct", v)}
          hint={`Entra no orçamento de moradia · aporte-meta total ${fmtPct(s.investContributionPct + s.housingContributionPct, 0)}`}
        />
      </Group>

      <Group title="Venda e compra">
        <PercentField label="Corretagem na venda" value={s.brokeragePct} onChange={(v) => set("brokeragePct", v)} />
        <PercentField label="ITBI + cartório (% do preço)" value={s.purchaseCostsPct} onChange={(v) => set("purchaseCostsPct", v)} />
        <div className="col-span-2 flex flex-col gap-2 lg:col-span-1">
          <Toggle label="Usar FGTS na entrada" checked={s.useFgts} onChange={(v) => set("useFgts", v)} />
        </div>
        <Segmented
          label="Condomínio + IPTU do imóvel novo"
          value={s.condoIptuMode}
          options={[
            { value: "fixed", label: "R$ fixo" },
            { value: "pct", label: "% do preço" },
          ]}
          onChange={(v) => set("condoIptuMode", v)}
        />
        {s.condoIptuMode === "fixed" ? (
          <NumberField label="Condomínio + IPTU (R$/mês)" value={s.condoIptuFixedMonthly} onChange={(v) => set("condoIptuFixedMonthly", v ?? 0)} />
        ) : (
          <PercentField label="Condomínio + IPTU (% do preço ao ano)" value={s.condoIptuPctAnnual} onChange={(v) => set("condoIptuPctAnnual", v)} />
        )}
      </Group>

      <Group title="Financiamento">
        <PercentField label="Juros (a.m.)" value={s.interestMonthly} onChange={(v) => set("interestMonthly", v)} />
        <PercentField label="Seguros (a.m. do saldo)" value={s.insuranceMonthly} onChange={(v) => set("insuranceMonthly", v)} />
        <PercentField label="LTV máximo" value={s.ltvMax} onChange={(v) => set("ltvMax", v)} />
        <PercentField label="Parcela máx. (% renda bruta)" value={s.maxInstallmentGrossPct} onChange={(v) => set("maxInstallmentGrossPct", v)} />
        <NumberField label="Prazo máximo do banco (meses)" value={s.maxTermMonths} onChange={(v) => set("maxTermMonths", Math.max(1, Math.round(v ?? 420)))} />
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Quitar até (regra 3)</span>
          <Input
            type="month"
            value={s.payoffDeadline.slice(0, 7)}
            onChange={(e) => e.target.value && set("payoffDeadline", `${e.target.value}-01`)}
          />
        </label>
      </Group>

      <Group title="Regras">
        <NumberField label="Reserva (meses de gasto)" value={s.reserveMonths} onChange={(v) => set("reserveMonths", Math.max(0, Math.round(v ?? 0)))} />
        <PercentField label="Meta de investido (% do patrimônio)" value={s.investedTargetPct} onChange={(v) => set("investedTargetPct", v)} />
        <Segmented
          label="Entrada pode usar (além de venda + FGTS)"
          value={s.downPaymentSource}
          options={[
            { value: "house_fund", label: "Só o fundo casa" },
            { value: "all", label: "Todos os investimentos" },
          ]}
          onChange={(v) => set("downPaymentSource", v)}
        />
        <Segmented
          label="Base do patrimônio (regra 2)"
          value={s.netWorthBasis}
          options={[
            { value: "gross", label: "Planilha (sem dívida)" },
            { value: "net", label: "Descontando dívida" },
          ]}
          onChange={(v) => set("netWorthBasis", v)}
        />
      </Group>

      <Group title="Projeção">
        <PercentField label="Rendimento dos investimentos (a.a.)" value={s.investmentReturnAnnual} onChange={(v) => set("investmentReturnAnnual", v)} />
        <PercentField label="Valorização do imóvel atual (a.a.)" value={s.currentHomeAppreciationAnnual} onChange={(v) => set("currentHomeAppreciationAnnual", v)} />
        <PercentField label="Valorização do imóvel-alvo (a.a.)" value={s.targetHomeAppreciationAnnual} onChange={(v) => set("targetHomeAppreciationAnnual", v)} />
        <PercentField label="Inflação (a.a.)" value={s.inflationAnnual} onChange={(v) => set("inflationAnnual", v)} />
        <PercentField label="Depreciação do carro (a.a.)" value={s.carDepreciationAnnual} onChange={(v) => set("carDepreciationAnnual", v)} />
        <PercentField label="Rendimento do FGTS (a.a.)" value={s.fgtsReturnAnnual} onChange={(v) => set("fgtsReturnAnnual", v)} />
        <PercentField label="Depósito FGTS (% renda bruta)" value={s.fgtsDepositPctGross} onChange={(v) => set("fgtsDepositPctGross", v)} />
        <NumberField label="Amortização da dívida atual (R$/mês)" value={s.currentDebtAmortizationMonthly} onChange={(v) => set("currentDebtAmortizationMonthly", v ?? 0)} hint="0 = saldo devedor constante" />
        <Segmented
          label="Aumento salarial"
          value={s.salaryGrowthMode}
          options={[
            { value: "fixed", label: "Fixo" },
            { value: "cagr", label: "CAGR histórico" },
          ]}
          onChange={(v) => set("salaryGrowthMode", v)}
        />
        {s.salaryGrowthMode === "fixed" && (
          <PercentField label="Aumento salarial (a.a.)" value={s.salaryGrowthAnnual} onChange={(v) => set("salaryGrowthAnnual", v)} />
        )}
        <NumberField label="Anos para o CAGR do salário" value={s.salaryCagrYears} onChange={(v) => set("salaryCagrYears", Math.min(10, Math.max(1, Math.round(v ?? 3))))} />
      </Group>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Gastos históricos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-6">
            <Segmented
              label="Estatística"
              value={s.spendingStat}
              options={[
                { value: "mean", label: "Média" },
                { value: "median", label: "Mediana" },
              ]}
              onChange={(v) => set("spendingStat", v)}
            />
            <Toggle label="Ignorar outliers" checked={s.ignoreOutliers} onChange={(v) => set("ignoreOutliers", v)} />
            {s.ignoreOutliers && (
              <Segmented
                label="Regra de outlier"
                value={s.outlierRule}
                options={[
                  { value: "transaction", label: "Débito individual ≥ R$" },
                  { value: "month", label: "Mês > k × mediana" },
                ]}
                onChange={(v) => set("outlierRule", v)}
              />
            )}
            {s.ignoreOutliers && s.outlierRule === "transaction" && (
              <NumberField className="w-40" label="Limite por débito (R$)" value={s.outlierTxThreshold} onChange={(v) => set("outlierTxThreshold", v ?? DEFAULT_SETTINGS.outlierTxThreshold)} />
            )}
            {s.ignoreOutliers && s.outlierRule === "month" && (
              <NumberField className="w-32" label="k (× mediana)" value={s.outlierMonthFactor} onChange={(v) => set("outlierMonthFactor", v ?? 2)} />
            )}
          </div>
          <div>
            <span className="text-xs font-medium text-muted-foreground">Categorias de moradia (excluídas dos gastos sem moradia)</span>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {categories.map((c) => (
                <Toggle
                  key={c.category_id}
                  label={`${c.category_name} (${c.category_id})`}
                  checked={s.housingCategoryIds.includes(c.category_id)}
                  onChange={(on) =>
                    set(
                      "housingCategoryIds",
                      on
                        ? [...s.housingCategoryIds, c.category_id].sort((a, b) => a - b)
                        : s.housingCategoryIds.filter((id) => id !== c.category_id)
                    )
                  }
                />
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

const POSITION_FIELDS: { key: keyof Position; label: string }[] = [
  { key: "invested", label: "Investido (sem FGTS e sem fundo casa)" },
  { key: "houseFund", label: "Fundo casa (único que entra na entrada)" },
  { key: "liquidReserve", label: "Reserva líquida (parte do investido)" },
  { key: "currentHomeValue", label: "Valor do imóvel atual" },
  { key: "currentHomeDebt", label: "Saldo devedor (Caixa)" },
  { key: "carValue", label: "Valor do carro" },
  { key: "fgtsBalance", label: "Saldo FGTS" },
]

export function SnapshotPanel({
  today,
  position,
  setPosition,
  saved,
  snapshots,
  suggested,
}: {
  today: string
  position: Position
  setPosition: (p: Position) => void
  saved: SnapshotData | null
  snapshots: SnapshotData[]
  suggested: SuggestedPosition
}) {
  const [date, setDate] = React.useState(today)
  const [pending, start] = React.useTransition()
  const [msg, setMsg] = React.useState<string | null>(null)
  const save = () =>
    start(async () => {
      const r = await saveHousingSnapshot(date, position, null)
      setMsg(r?.error ? `Erro: ${r.error}` : "Snapshot salvo.")
    })

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">
          Posição atual {saved ? `(snapshot de ${saved.snapshotDate})` : "(sugerida do banco — ainda sem snapshot salvo)"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {POSITION_FIELDS.map((f) => (
            <NumberField
              key={f.key}
              label={`${f.label} (R$)`}
              value={position[f.key] ?? 0}
              onChange={(v) => setPosition({ ...position, [f.key]: Math.max(0, v ?? 0) })}
              hint={`Banco: ${(suggested.position[f.key] ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Data do snapshot</span>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <Button onClick={save} disabled={pending}>
            {pending ? "Salvando…" : "Salvar snapshot"}
          </Button>
          <Button variant="outline" onClick={() => setPosition(suggested.position)}>
            Usar valores do banco
          </Button>
          {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
        </div>
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">De onde vêm os valores sugeridos</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {POSITION_FIELDS.map((f) => (
              <li key={f.key}>
                <span className="font-medium">{f.label}:</span> {suggested.provenance[f.key]}
              </li>
            ))}
          </ul>
        </details>
        {snapshots.length > 1 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Snapshots anteriores</summary>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  {POSITION_FIELDS.map((f) => (
                    <TableHead key={f.key}>{f.label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshots.map((sn) => (
                  <TableRow key={sn.snapshotDate}>
                    <TableCell>{sn.snapshotDate}</TableCell>
                    {POSITION_FIELDS.map((f) => (
                      <TableCell key={f.key}>
                        <Money value={sn[f.key] ?? 0} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </details>
        )}
      </CardContent>
    </Card>
  )
}

export function HistoryPanel({ history }: { history: HistorySummary }) {
  const h = history
  const rows: { label: string; value: React.ReactNode; source: string }[] = [
    { label: "Meu salário líquido (média 12m)", value: <Money value={h.salaryMonthlyAvg12} />, source: h.provenance.salary },
    {
      label: "CAGR do salário",
      value: h.salaryCagr != null ? fmtPct(h.salaryCagr) : "sem histórico",
      source: h.provenance.salaryCagr,
    },
    { label: "Gastos sem moradia (mês)", value: <Money value={h.nonHousingSpendingMonthly} />, source: h.provenance.nonHousingSpending },
    { label: "Gastos com moradia atual (mês)", value: <Money value={h.housingSpendingMonthly} />, source: h.provenance.housingSpending },
    { label: "Aporte histórico (mês)", value: <Money value={h.contributionMonthlyAvg} />, source: h.provenance.contribution },
  ]
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">
          Números históricos ({fmtMonth(h.windowStart)} a {fmtMonth(h.windowEnd)})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Table>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.label}>
                <TableCell className="font-medium">{r.label}</TableCell>
                <TableCell className="text-right tabular-nums">{r.value}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.source}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {h.outliers.length > 0 && (
          <details className="text-xs" open>
            <summary className="cursor-pointer text-muted-foreground">
              {h.outliers.length} outlier(s) ignorado(s)
            </summary>
            <ul className="mt-2 space-y-0.5 pl-4">
              {h.outliers.map((o, i) => (
                <li key={i}>
                  {fmtMonth(o.month)} — <Money value={o.amount} /> {o.kind === "month" ? "(mês inteiro)" : o.description}
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  )
}
