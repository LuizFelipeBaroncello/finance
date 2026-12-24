"use client";

import { useEffect, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  ChartNoAxesColumn,
  House,
  Inbox,
  Landmark,
  Plus,
  Settings,
  Target,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useProfile, useProvisionalCount, warmUp } from "../_data/queries";
import { HomeScreen } from "../_screens/home";
import { Empty, Skeleton } from "./kit";
import { HideToggle } from "./page";
import { NavLink, useRoute } from "./router";
import { Toasts } from "./toast";
import { TxSheetHost, openTx } from "./tx-sheet";

const loaders = {
  extrato: () => import("../_screens/statement"),
  revisar: () => import("../_screens/review"),
  importar: () => import("../_screens/import"),
  analises: () => import("../_screens/analysis"),
  planejar: () => import("../_screens/planning"),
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
          <Empty title="Essa tela não existe" action={<NavLink href="/new" className="font-semibold text-n-accent">Voltar ao início</NavLink>} />
        )}
      </main>
      <TabBar section={section} />
      <TxSheetHost />
      <Toasts />
    </>
  );
}

type Item = { href: string; label: string; icon: LucideIcon };

const START: Item[] = [
  { href: "/new", label: "Início", icon: House },
  { href: "/new/extrato", label: "Extrato", icon: ArrowLeftRight },
];
const END: Item[] = [
  { href: "/new/analises", label: "Análises", icon: ChartNoAxesColumn },
  { href: "/new/planejar", label: "Planejar", icon: Target },
];

const sectionOf = (href: string) => href.replace(/^\/new\/?/, "");

/** Barra do celular: fica na altura do polegar, acima do indicador de início. */
function TabBar({ section }: { section: string }) {
  const review = useProvisionalCount();
  const tab = (item: Item) => {
    const active = sectionOf(item.href) === section;
    const Icon = item.icon;
    return (
      <NavLink
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-full text-[11px] font-medium transition active:scale-95",
          active ? "text-white" : "text-white/60",
        )}
      >
        <Icon className="size-[22px]" strokeWidth={active ? 2.3 : 1.8} />
        {item.label}
        {item.href === "/new/extrato" && !!review.data && (
          <span
            className="absolute right-[calc(50%-1.25rem)] top-1.5 size-2.5 rounded-full bg-n-orange ring-2 ring-n-night"
            aria-label={`${review.data} para revisar`}
          />
        )}
      </NavLink>
    );
  };
  return (
    <nav
      aria-label="Principal"
      className="n-nav fixed inset-x-0 z-40 mx-auto flex w-[calc(100%-1.5rem)] max-w-md items-center rounded-full bg-n-night p-1.5 shadow-n-float lg:hidden"
    >
      {START.map(tab)}
      <button
        type="button"
        aria-label="Nova transação"
        onClick={() => openTx()}
        className="mx-1 grid size-14 shrink-0 place-items-center rounded-full bg-n-accent text-white transition active:scale-90"
      >
        <Plus className="size-7" strokeWidth={2.2} />
      </button>
      {END.map(tab)}
    </nav>
  );
}

const SIDE: Item[] = [
  ...START,
  { href: "/new/revisar", label: "Revisar", icon: Inbox },
  { href: "/new/importar", label: "Importar", icon: Upload },
  ...END,
  { href: "/new/patrimonio", label: "Patrimônio", icon: Landmark },
  { href: "/new/ajustes", label: "Ajustes", icon: Settings },
];

function Sidebar({ section }: { section: string }) {
  const review = useProvisionalCount();
  const profile = useProfile();
  return (
    <aside className="fixed inset-y-3 left-3 z-30 hidden w-60 flex-col rounded-[26px] bg-n-card p-3 lg:flex">
      <div className="flex items-center gap-2.5 px-3 pb-5 pt-3">
        <Logo />
        <span className="text-[18px] font-semibold tracking-[-0.03em]">Feed Level</span>
      </div>
      <nav aria-label="Principal" className="flex flex-col gap-1">
        {SIDE.map((item) => {
          const active = sectionOf(item.href) === section;
          const Icon = item.icon;
          return (
            <NavLink
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-12 items-center gap-3 rounded-full px-4 text-[15px] font-medium transition",
                active ? "bg-n-night text-white" : "text-n-ink hover:bg-n-sunk",
              )}
            >
              <Icon className="size-5" strokeWidth={1.9} />
              {item.label}
              {item.href === "/new/revisar" && !!review.data && (
                <span className="ml-auto rounded-full bg-n-peach px-2 py-0.5 text-[12px] font-semibold text-n-ink">
                  {review.data}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>
      <button
        type="button"
        onClick={() => openTx()}
        className="mt-4 flex h-12 items-center justify-center gap-2 rounded-full bg-n-accent text-[15px] font-semibold text-white transition hover:bg-[#3526cf] active:scale-[0.98]"
      >
        <Plus className="size-5" /> Nova transação
      </button>
      <div className="mt-auto flex items-center gap-2 rounded-2xl bg-n-sunk py-2 pl-4 pr-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">{profile.data?.name ?? "…"}</p>
          <p className="truncate text-[12px] text-n-ink-2">{profile.data?.email}</p>
        </div>
        <HideToggle className="size-10" />
      </div>
    </aside>
  );
}

/** Três traços nivelando: o "level" do nome. */
function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
      <rect width="32" height="32" rx="10" fill="var(--color-n-accent)" />
      <path d="M9 21v-4M16 21V11M23 21v-7" stroke="white" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}
