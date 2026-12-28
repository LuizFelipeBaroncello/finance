"use client";

import { PageHeader, SubTabs } from "../_ui/page";
import { useRoute } from "../_ui/router";
import { FreeSpendingView } from "./planning-free";
import { MonthPlanView } from "./planning-month";
import { PeriodGoalsView } from "./planning-periods";
import { HouseSplitView } from "./planning-split";
import { TargetsView } from "./planning-targets";
import { YearView } from "./planning-year";

const TABS = [
  { href: "/new/planejar", label: "Mês" },
  { href: "/new/planejar/ano", label: "Ano" },
  { href: "/new/planejar/livre", label: "Uso livre" },
  { href: "/new/planejar/dividir", label: "Dividir" },
  { href: "/new/planejar/metas", label: "Metas" },
  { href: "/new/planejar/periodos", label: "Por período" },
  { href: "/new/proximo", label: "Próximo" },
];

const VIEWS: Record<string, React.ComponentType> = {
  ano: YearView,
  livre: FreeSpendingView,
  dividir: HouseSplitView,
  metas: TargetsView,
  periodos: PeriodGoalsView,
};

export function PlanningTabs({ current }: { current: string }) {
  return <SubTabs label="Planejar" current={current} items={TABS} />;
}

export default function PlanningScreen() {
  const { sub } = useRoute();
  const View = VIEWS[sub] ?? MonthPlanView;
  return (
    <>
      <PageHeader title="Planejar" />
      <PlanningTabs current={VIEWS[sub] ? `/new/planejar/${sub}` : "/new/planejar"} />
      <View />
    </>
  );
}
