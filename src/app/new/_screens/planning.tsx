"use client";

import { PageHeader, SubTabs } from "../_ui/page";
import { useRoute } from "../_ui/router";
import { FreeSpendingView } from "./planning-free";
import { PeriodGoalsView } from "./planning-periods";
import { TargetsView } from "./planning-targets";

const TABS = [
  { href: "/new/planejar", label: "Uso livre" },
  { href: "/new/planejar/metas", label: "Metas do mês" },
  { href: "/new/planejar/periodos", label: "Por período" },
];

export default function PlanningScreen() {
  const { sub } = useRoute();
  const current = TABS.find((t) => sub && t.href.endsWith(`/${sub}`)) ?? TABS[0];
  return (
    <>
      <PageHeader title="Planejar" />
      <SubTabs label="Planejar" current={current.href} items={TABS} />
      {sub === "metas" ? <TargetsView /> : sub === "periodos" ? <PeriodGoalsView /> : <FreeSpendingView />}
    </>
  );
}
