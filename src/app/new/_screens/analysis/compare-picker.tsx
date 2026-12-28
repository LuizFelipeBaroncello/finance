"use client";

import { useQuery } from "@tanstack/react-query";
import { todayInAppTz } from "@/lib/dates";
import { firstDateQuery } from "../../_data/queries";
import { MAX_OTHERS, effective, othersOf, presets, togglePeriod, type Choice, type Saved } from "../../_lib/compare";
import { periodRange, periodShort, samePeriod, type Period } from "../../_lib/periods";
import { Button, Chip } from "../../_ui/kit";
import { PeriodGrid } from "../../_ui/page";
import { Sheet } from "../../_ui/sheet";

/** Com que períodos comparar: um atalho, ou tocar em cada um na grade. */
export function ComparePicker({
  open,
  onClose,
  base,
  choice,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  base: Period;
  choice: Saved;
  onChange: (choice: Saved) => void;
}) {
  const first = useQuery(firstDateQuery);
  const today = todayInAppTz();
  const others = othersOf(base, choice);
  const picked = (p: Period) => others.some((o) => samePeriod(o.period, p));
  const full = others.length >= MAX_OTHERS;
  const now = effective(base, choice);
  const isActive = (c: Choice) =>
    "follow" in c && "follow" in now && c.follow === now.follow && c.count === now.count;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Comparar ${periodShort(base)} com`}
      description={full ? `Limite de ${MAX_OTHERS} períodos. Tire um para pôr outro.` : "Toque em quantos quiser."}
      footer={
        <Button size="lg" onClick={onClose}>
          Comparar com {others.length === 1 ? "1 período" : `${others.length} períodos`}
        </Button>
      }
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {presets(base, first.data ?? null).map((p) => (
          <Chip key={p.label} active={isActive(p.choice)} onClick={() => onChange(p.choice)}>
            {p.label}
          </Chip>
        ))}
      </div>
      <PeriodGrid
        unit={base.unit}
        start={base.year}
        selected={picked}
        disabled={(p) => samePeriod(p, base) || periodRange(p).from > today || (full && !picked(p))}
        onPick={(p) => onChange(togglePeriod(base, choice, p))}
      />
    </Sheet>
  );
}
