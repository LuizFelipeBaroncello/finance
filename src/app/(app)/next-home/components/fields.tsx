"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

export const fmtPct = (v: number, digits = 1) =>
  `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`

export const fmtMonth = (ym: string) => {
  const [y, m] = ym.split("-")
  return `${m}/${y}`
}

function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground/80">{hint}</span>}
    </label>
  )
}

/** Número com edição livre; propaga só valores válidos. */
export function NumberField({
  label,
  value,
  onChange,
  hint,
  step = "any",
  prefix,
  className,
}: {
  label: string
  value: number | null
  onChange: (v: number | null) => void
  hint?: string
  step?: string
  prefix?: string
  className?: string
}) {
  const [raw, setRaw] = React.useState(value == null ? "" : String(value))
  React.useEffect(() => {
    if (value == null) return
    setRaw((r) => (Number(r.replace(",", ".")) === value ? r : String(value)))
  }, [value])
  return (
    <Field label={label} hint={hint} className={className}>
      <div className="flex items-center gap-1.5">
        {prefix && <span className="text-xs text-muted-foreground">{prefix}</span>}
        <Input
          inputMode="decimal"
          step={step}
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value)
            const t = e.target.value.trim()
            if (t === "") return onChange(null)
            // "1.234,56" → 1234.56; "1234.56" → 1234.56
            const v = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t)
            if (Number.isFinite(v)) onChange(v)
          }}
        />
      </div>
    </Field>
  )
}

/** Percentual exibido como 10,5 e armazenado como 0.105. */
export function PercentField({
  label,
  value,
  onChange,
  hint,
  digits = 4,
  className,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  hint?: string
  digits?: number
  className?: string
}) {
  const shown = Number((value * 100).toFixed(digits))
  const [raw, setRaw] = React.useState(String(shown).replace(".", ","))
  React.useEffect(() => {
    setRaw((r) => (Number(r.replace(",", ".")) === shown ? r : String(shown).replace(".", ",")))
  }, [shown])
  return (
    <Field label={label} hint={hint} className={className}>
      <div className="flex items-center gap-1.5">
        <Input
          inputMode="decimal"
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value)
            const v = Number(e.target.value.replace(",", "."))
            if (e.target.value.trim() !== "" && Number.isFinite(v)) onChange(v / 100)
          }}
        />
        <span className="text-xs text-muted-foreground">%</span>
      </div>
    </Field>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  hint?: string
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  )
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="space-y-1">
      {label && <span className="text-xs font-medium text-muted-foreground">{label}</span>}
      <div className="inline-flex rounded-lg bg-muted p-0.5">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            onClick={() => onChange(o.value)}
            className={cn(
              "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              o.value === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
