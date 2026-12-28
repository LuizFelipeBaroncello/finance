"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, Eye, EyeOff } from "lucide-react";
import { useCurrencyVisibility } from "@/lib/currency";
import { todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { firstDateQuery, useProfile } from "../_data/queries";
import {
  capitalize,
  monthName,
  periodLabel,
  periodOf,
  samePeriod,
  shiftPeriod,
  type Period,
  type PeriodUnit,
} from "../_lib/periods";
import { AlertsBell } from "./bill-alerts";
import { IconButton, Segmented } from "./kit";
import { NavLink, go } from "./router";
import { Sheet, useSheet } from "./sheet";
import { createStore } from "./store";

export function HideToggle({ className }: { className?: string }) {
  const { hidden, toggle } = useCurrencyVisibility();
  return (
    <IconButton
      label={hidden ? "Mostrar valores" : "Esconder valores"}
      onClick={toggle}
      className={className}
    >
      {hidden ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
    </IconButton>
  );
}

export function AvatarLink({ className }: { className?: string }) {
  const { data } = useProfile();
  const initials = (data?.name ?? "")
    .split(" ")
    .slice(0, 2)
    .map((n) => n.charAt(0))
    .join("")
    .toUpperCase();
  return (
    <NavLink
      href="/new/ajustes"
      aria-label="Ajustes"
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-full bg-n-night text-[15px] font-semibold text-white",
        className,
      )}
    >
      {initials || "·"}
    </NavLink>
  );
}

export function PageHeader({
  title,
  sub,
  back,
  actions,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  back?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-4 flex items-center gap-3">
      {back && (
        <IconButton label="Voltar" onClick={() => go(back)}>
          <ArrowLeft className="size-5" />
        </IconButton>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[27px] font-semibold leading-tight tracking-[-0.03em]">
          {title}
        </h1>
        {sub && <p className="truncate text-[14px] text-n-ink-2">{sub}</p>}
      </div>
      {actions}
      {!back && <AlertsBell className="lg:hidden" />}
      <HideToggle className="lg:hidden" />
      {!back && <AvatarLink className="lg:hidden" />}
    </header>
  );
}

/** Abas de uma seção; cada uma tem endereço próprio, então o voltar funciona. */
export function SubTabs({
  label,
  current,
  items,
}: {
  label: string;
  current: string;
  items: { href: string; label: string }[];
}) {
  return (
    <nav aria-label={label} className="mb-3 lg:mb-4">
      {/* Muitas abas viram duas linhas no celular: rolando de lado, sumiam. */}
      <div
        className={cn(
          "gap-1 bg-n-card p-1 lg:flex lg:w-max lg:rounded-full",
          items.length > 4 ? "grid grid-cols-3 rounded-3xl" : "flex rounded-full",
        )}
      >
        {items.map((i) => {
          const active = i.href === current;
          return (
            <NavLink
              key={i.href}
              href={i.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "grid h-10 min-w-0 flex-1 place-items-center whitespace-nowrap rounded-full px-2 text-[14px] font-medium transition lg:flex-none lg:px-4",
                active ? "bg-n-solid text-n-on-solid" : "text-n-ink-2 hover:text-n-ink",
              )}
            >
              {i.label}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

/* ── Período ────────────────────────────────────────────────────────────── */

/** Extrato e análises andam juntos: trocar o mês em um vale para o outro. */
export const periodStore = createStore<Period | null>(null);

export function usePeriod(): [Period, (p: Period) => void] {
  const stored = periodStore.use();
  return [stored ?? periodOf(todayInAppTz(), "month"), periodStore.set];
}

const UNIT_LABEL: Record<PeriodUnit, string> = {
  month: "Mês",
  quarter: "Trimestre",
  semester: "Semestre",
  year: "Ano",
};

export function PeriodNav({
  period,
  onChange,
  units = ["month", "quarter", "year"],
  className,
}: {
  period: Period;
  onChange: (p: Period) => void;
  units?: PeriodUnit[];
  className?: string;
}) {
  const sheet = useSheet();
  return (
    <div className={cn("flex items-center rounded-full bg-n-card p-0.5", className)}>
      <IconButton label="Período anterior" onClick={() => onChange(shiftPeriod(period, -1))}>
        <ChevronLeft className="size-5" />
      </IconButton>
      <button
        type="button"
        onClick={() => sheet.show(true)}
        className="h-11 min-w-0 flex-1 truncate rounded-full px-2 text-[16px] font-semibold hover:bg-n-sunk"
      >
        {periodLabel(period)}
      </button>
      <IconButton label="Próximo período" onClick={() => onChange(shiftPeriod(period, 1))}>
        <ChevronRight className="size-5" />
      </IconButton>
      <PeriodSheet
        key={sheet.key}
        open={sheet.open}
        onClose={sheet.close}
        period={period}
        onChange={(p) => {
          onChange(p);
          sheet.close();
        }}
        units={units}
      />
    </div>
  );
}

function PeriodSheet({
  open,
  onClose,
  period,
  onChange,
  units,
}: {
  open: boolean;
  onClose: () => void;
  period: Period;
  onChange: (p: Period) => void;
  units: PeriodUnit[];
}) {
  const [unit, setUnit] = useState<PeriodUnit>(period.unit);
  return (
    <Sheet open={open} onClose={onClose} title="Período">
      {units.length > 1 && (
        <Segmented
          onCard
          label="Tamanho do período"
          value={unit}
          onChange={setUnit}
          options={units.map((u) => ({ value: u, label: UNIT_LABEL[u] }))}
          className="mb-4"
        />
      )}
      <PeriodGrid unit={unit} start={period.year} selected={(o) => samePeriod(o, period)} onPick={onChange} />
    </Sheet>
  );
}

/** Meses, trimestres ou semestres de um ano, ou a lista de anos. */
export function PeriodGrid({
  unit,
  start,
  selected,
  disabled,
  onPick,
}: {
  unit: PeriodUnit;
  /** Ano que aparece primeiro. */
  start: number;
  selected: (p: Period) => boolean;
  disabled?: (p: Period) => boolean;
  onPick: (p: Period) => void;
}) {
  const [year, setYear] = useState(start);
  const first = useQuery(firstDateQuery);
  const now = periodOf(todayInAppTz(), unit);
  const firstYear = Math.min(Number(first.data?.slice(0, 4) ?? now.year), start);

  const options: Period[] =
    unit === "year"
      ? Array.from({ length: now.year - firstYear + 1 }, (_, i) => ({
          unit,
          year: now.year - i,
          index: 1,
        }))
      : Array.from({ length: { month: 12, quarter: 4, semester: 2 }[unit] }, (_, i) => ({
          unit,
          year,
          index: i + 1,
        }));

  return (
    <>
      {unit !== "year" && (
        <div className="mb-3 flex items-center justify-between">
          <IconButton label="Ano anterior" onClick={() => setYear(year - 1)}>
            <ChevronLeft className="size-5" />
          </IconButton>
          <span className="text-[18px] font-semibold">{year}</span>
          <IconButton label="Próximo ano" onClick={() => setYear(year + 1)}>
            <ChevronRight className="size-5" />
          </IconButton>
        </div>
      )}
      <div className={cn("grid gap-2 pb-2", unit === "month" || unit === "year" ? "grid-cols-3" : "grid-cols-2")}>
        {options.map((o) => {
          const on = selected(o);
          return (
            <button
              key={`${o.year}-${o.index}`}
              type="button"
              onClick={() => onPick(o)}
              aria-pressed={on}
              disabled={disabled?.(o)}
              className={cn(
                "h-12 rounded-2xl text-[15px] font-medium transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
                on ? "bg-n-solid text-n-on-solid" : "bg-n-sunk hover:bg-n-line",
                !on && samePeriod(o, now) && "ring-2 ring-n-accent",
              )}
            >
              {o.unit === "month" ? capitalize(monthName(o.index)) : periodLabel(o)}
            </button>
          );
        })}
      </div>
    </>
  );
}
