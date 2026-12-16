"use client"

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { formatBRL, MASK, useCurrencyVisibility } from "@/lib/currency"
import type { ProjectionPoint } from "@/lib/housing/projection"
import { fmtMonth } from "./fields"

export function ProjectionChart({
  points,
  crossing,
}: {
  points: ProjectionPoint[]
  crossing: ProjectionPoint | null
}) {
  const { hidden } = useCurrencyVisibility()
  const short = (v: number) =>
    hidden ? MASK : Math.abs(v) >= 1e6 ? `R$ ${(v / 1e6).toFixed(2)}M` : `R$ ${(v / 1e3).toFixed(0)}k`
  const data = points.map((p) => ({
    label: fmtMonth(p.month),
    max: Math.round(p.maxPrice),
    maxReal: Math.round(p.maxPriceReal),
    alvo: p.targetPrice != null ? Math.round(p.targetPrice) : null,
  }))
  const hasTarget = points.some((p) => p.targetPrice != null)

  return (
    <ResponsiveContainer width="100%" height={340}>
      <LineChart data={data} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={24} />
        <YAxis tickFormatter={short} tick={{ fontSize: 11 }} width={72} />
        <Tooltip
          formatter={(v, name) => [hidden ? MASK : formatBRL(Number(v)), String(name)]}
          contentStyle={{ fontSize: 12 }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="max" name="Imóvel máximo (nominal)" stroke="#3b82f6" dot={false} strokeWidth={2} />
        <Line
          type="monotone"
          dataKey="maxReal"
          name="Imóvel máximo (R$ de hoje)"
          stroke="#3b82f6"
          strokeDasharray="4 4"
          dot={false}
          strokeWidth={1.5}
        />
        {hasTarget && (
          <Line type="monotone" dataKey="alvo" name="Preço do imóvel-alvo" stroke="#f97316" dot={false} strokeWidth={2} />
        )}
        {crossing && (
          <ReferenceLine
            x={fmtMonth(crossing.month)}
            stroke="#22c55e"
            strokeDasharray="3 3"
            label={{ value: "dá para comprar", position: "insideTopRight", fontSize: 11, fill: "#22c55e" }}
          />
        )}
      </LineChart>
    </ResponsiveContainer>
  )
}
