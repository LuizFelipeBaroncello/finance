"use client";

import { PageHeader, SubTabs } from "../../_ui/page";
import { useRoute } from "../../_ui/router";
import { CalendarView } from "./calendar";
import { CategoriesView } from "./categories";
import { CompareView } from "./compare";
import { FlowView } from "./flow";
import { Overview } from "./overview";
import { ReportView } from "./report";

const TABS = [
  { href: "/new/analises", label: "Resumo", view: Overview },
  { href: "/new/analises/calendario", label: "Calendário", view: CalendarView },
  { href: "/new/analises/categorias", label: "Categorias", view: CategoriesView },
  { href: "/new/analises/comparar", label: "Comparar", view: CompareView },
  { href: "/new/analises/fluxo", label: "Fluxo", view: FlowView },
  { href: "/new/analises/relatorio", label: "Relatório", view: ReportView },
];

export default function AnalysisScreen() {
  const { sub } = useRoute();
  const current = TABS.find((t) => sub && t.href.endsWith(`/${sub}`)) ?? TABS[0];
  const View = current.view;
  return (
    <>
      <PageHeader title="Análises" />
      <SubTabs label="Análises" current={current.href} items={TABS} />
      <View />
    </>
  );
}
