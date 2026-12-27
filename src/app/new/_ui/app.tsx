"use client";

import { useEffect, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import { warmUp } from "../_data/queries";
import { HomeScreen } from "../_screens/home";
import { AlertsHost } from "./bill-alerts";
import { Empty, Skeleton } from "./kit";
import { Sidebar, TabBar } from "./nav";
import { usePrefsSync } from "./prefs";
import { NavLink, useRoute } from "./router";
import { Toasts } from "./toast";
import { TxSheetHost } from "./tx-sheet";

const loaders = {
  extrato: () => import("../_screens/statement"),
  revisar: () => import("../_screens/review"),
  importar: () => import("../_screens/import"),
  analises: () => import("../_screens/analysis"),
  planejar: () => import("../_screens/planning"),
  proximo: () => import("../_screens/next"),
  patrimonio: () => import("../_screens/wealth"),
  ajustes: () => import("../_screens/settings"),
};

const loading = () => (
  <div className="space-y-4">
    <Skeleton className="h-11 w-48" />
    <Skeleton className="h-40" />
    <Skeleton className="h-72" />
  </div>
);

const screens: Record<string, React.ComponentType> = {
  "": HomeScreen,
  extrato: dynamic(loaders.extrato, { loading }),
  revisar: dynamic(loaders.revisar, { loading }),
  importar: dynamic(loaders.importar, { loading }),
  analises: dynamic(loaders.analises, { loading }),
  planejar: dynamic(loaders.planejar, { loading }),
  proximo: dynamic(loaders.proximo, { loading }),
  patrimonio: dynamic(loaders.patrimonio, { loading }),
  ajustes: dynamic(loaders.ajustes, { loading }),
};

// O código da tela pedida começa a baixar junto com a página, sem esperar a
// hidratação.
if (typeof window !== "undefined") {
  const first = window.location.pathname.split("/")[2] as keyof typeof loaders | undefined;
  if (first && first in loaders) void loaders[first]();
}

const noop = () => () => {};
/** Falso no servidor e na hidratação, verdadeiro logo depois. */
const useInBrowser = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

export function NewApp() {
  usePrefsSync();
  const qc = useQueryClient();
  const { section } = useRoute();
  // O HTML é gerado no build: uma tela desenhada lá levaria a data daquele dia.
  const inBrowser = useInBrowser();
  const Screen = screens[section];

  useEffect(() => {
    warmUp(qc);
    // Baixa o código das outras telas em segundo plano; o primeiro toque em cada
    // aba já encontra tudo pronto.
    const id = window.setTimeout(() => {
      for (const load of Object.values(loaders)) void load();
    }, 1500);
    return () => window.clearTimeout(id);
  }, [qc]);

  return (
    <>
      <Sidebar section={section} />
      <main key={section} className="n-page n-enter mx-auto w-full max-w-[1500px]">
        {!inBrowser ? (
          loading()
        ) : Screen ? (
          <Screen />
        ) : (
          <Empty title="Essa tela não existe" action={<NavLink href="/new" className="font-semibold text-n-accent-ink">Voltar ao início</NavLink>} />
        )}
      </main>
      <TabBar section={section} />
      <TxSheetHost />
      <AlertsHost />
      <Toasts />
    </>
  );
}
