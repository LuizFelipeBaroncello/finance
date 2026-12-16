"use client"

import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Money } from "@/lib/currency"
import { RULE_LABELS, type Evaluation, type RuleId, type RuleStatus } from "@/lib/housing/engine"
import { addMonths } from "@/lib/housing/history"
import { fmtMonth, fmtPct } from "./fields"

function detail(r: RuleStatus, ev: Evaluation, startMonth: string, a: { reserveMonths: number; investedTargetPct: number; ltvMax: number; maxInstallmentGrossPct: number }) {
  switch (r.id) {
    case "r1_budget":
      return (
        <>
          custo <Money value={ev.housingCostMonthly} /> vs orçamento <Money value={ev.housingBudgetMonthly} />
        </>
      )
    case "r2_invested":
      return (
        <>
          investido <Money value={ev.investedAfter} /> = {fmtPct(ev.investedPctAfter)} de <Money value={ev.netWorthAfter} /> (antes{" "}
          {fmtPct(ev.investedPctBefore)}; meta {fmtPct(a.investedTargetPct, 0)})
        </>
      )
    case "r3_term":
      return ev.financed > 0 && ev.termMonths > 0
        ? <>prazo {ev.termMonths} meses, quitação em {fmtMonth(addMonths(startMonth, ev.termMonths))}</>
        : ev.financed > 0
          ? <>prazo-limite já passou: não cabe financiamento</>
          : <>sem financiamento</>
    case "r4_reserve":
      return (
        <>
          reserva <Money value={ev.reserveAfter} /> vs {a.reserveMonths} meses = <Money value={ev.reserveRequired} />
        </>
      )
    case "bank_ltv":
      return (
        <>
          financiado <Money value={ev.financed} /> = {fmtPct(ev.price > 0 ? ev.financed / ev.price : 0)} (máx. {fmtPct(a.ltvMax, 0)})
        </>
      )
    case "bank_dti":
      return (
        <>
          parcela <Money value={Number.isFinite(ev.firstInstallment) ? ev.firstInstallment : 0} /> (máx. {fmtPct(a.maxInstallmentGrossPct, 0)} da renda bruta)
        </>
      )
  }
}

export function RulesTable({
  evaluation,
  startMonth,
  assumptions,
  limiting = [],
}: {
  evaluation: Evaluation
  startMonth: string
  assumptions: { reserveMonths: number; investedTargetPct: number; ltvMax: number; maxInstallmentGrossPct: number }
  limiting?: RuleId[]
}) {
  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Regra</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Folga</TableHead>
            <TableHead>Detalhe</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {evaluation.rules.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">
                {RULE_LABELS[r.id]}
                {limiting.includes(r.id) && (
                  <Badge variant="outline" className="ml-2">trava</Badge>
                )}
              </TableCell>
              <TableCell>
                {r.ok ? <Badge variant="secondary">OK</Badge> : <Badge variant="destructive">Falha</Badge>}
              </TableCell>
              <TableCell className={r.ok ? "text-right tabular-nums" : "text-right tabular-nums text-destructive"}>
                {r.unit === "meses" ? (
                  `${Math.round(r.slack)} meses`
                ) : Number.isFinite(r.slack) ? (
                  <>
                    <Money value={r.slack} />
                    {r.unit === "R$/mês" && "/mês"}
                  </>
                ) : (
                  "—"
                )}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {detail(r, evaluation, startMonth, assumptions)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
