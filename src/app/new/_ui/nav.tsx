"use client";

import {
  ArrowLeftRight,
  Bell,
  Building2,
  ChartNoAxesColumn,
  Ellipsis,
  House,
  Inbox,
  KeyRound,
  Landmark,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Shapes,
  Sun,
  Target,
  Upload,
  Wallet,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { useCurrencyVisibility } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { useBillAlerts, useProfile, useProvisionalCount } from "../_data/queries";
import type { Theme } from "../_lib/prefs";
import { AlertCount, alertsText, openAlerts } from "./bill-alerts";
import { IconButton, Segmented, Toggle } from "./kit";
import { HideToggle } from "./page";
import { useRail, useTheme } from "./prefs";
import { NavLink } from "./router";
import { Sheet, useSheet } from "./sheet";
import { openTx } from "./tx-sheet";

type Item = { href: string; label: string; icon: LucideIcon };

const START: Item[] = [
  { href: "/new", label: "Início", icon: House },
  { href: "/new/extrato", label: "Extrato", icon: ArrowLeftRight },
];
const PLAN: Item = { href: "/new/planejar", label: "Planejar", icon: Target };
const END: Item[] = [{ href: "/new/analises", label: "Análises", icon: ChartNoAxesColumn }, PLAN];
const REVIEW: Item = { href: "/new/revisar", label: "Revisar", icon: Inbox };
const IMPORT: Item = { href: "/new/importar", label: "Importar", icon: Upload };
const WEALTH: Item = { href: "/new/patrimonio", label: "Patrimônio", icon: Landmark };
const SETTINGS: Item = { href: "/new/ajustes", label: "Ajustes", icon: Settings };

const SIDE: Item[] = [...START, REVIEW, IMPORT, ...END, WEALTH, SETTINGS];

/** O que não cabe na barra do celular. */
const MORE: Item[] = [
  REVIEW,
  IMPORT,
  WEALTH,
  { href: "/new/ajustes/contas", label: "Contas", icon: Wallet },
  { href: "/new/ajustes/categorias", label: "Categorias", icon: Shapes },
  { href: "/new/ajustes/regras", label: "Regras", icon: Wand2 },
  { href: "/new/ajustes/instituicoes", label: "Instituições", icon: Building2 },
  { href: "/new/proximo", label: "Imóvel e carro", icon: KeyRound },
  SETTINGS,
];

const sectionOf = (href: string) => href.replace(/^\/new\/?/, "");
/** O próximo imóvel ou carro é uma aba de Planejar com endereço próprio. */
const tabOf = (section: string) => (section === "proximo" ? "planejar" : section);

/* ── Tema ───────────────────────────────────────────────────────────────── */

export function ThemeToggle({ className }: { className?: string }) {
  const { dark, setTheme } = useTheme();
  return (
    <IconButton
      label={dark ? "Usar tema claro" : "Usar tema escuro"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={className}
    >
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </IconButton>
  );
}

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="space-y-2">
      <p className="text-[16px] font-medium">Tema</p>
      <Segmented<Theme>
        onCard
        label="Tema"
        value={theme}
        onChange={setTheme}
        options={[
          { value: "system", label: "Automático" },
          { value: "light", label: "Claro" },
          { value: "dark", label: "Escuro" },
        ]}
      />
    </div>
  );
}

/* ── Celular ────────────────────────────────────────────────────────────── */

const TAB =
  "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-[11px] font-medium transition active:scale-95";

/** Barra do celular: fica na altura do polegar, acima do indicador de início. */
export function TabBar({ section }: { section: string }) {
  const review = useProvisionalCount();
  const { due } = useBillAlerts();
  const more = useSheet();
  const inBar = [...START, ...END].some((i) => sectionOf(i.href) === tabOf(section));
  const tab = (item: Item) => {
    const active = sectionOf(item.href) === tabOf(section);
    const Icon = item.icon;
    return (
      <NavLink
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(TAB, active ? "text-white" : "text-white/60")}
      >
        <Icon className="size-[22px]" strokeWidth={active ? 2.3 : 1.8} />
        {item.label}
        {item === PLAN && due.length > 0 && (
          <>
            <AlertCount value={due.length} className="absolute left-[calc(50%+0.25rem)] top-0.5 ring-2 ring-n-night" />
            <span className="sr-only">, {alertsText(due.length)}</span>
          </>
        )}
      </NavLink>
    );
  };
  return (
    <>
      <nav
        aria-label="Principal"
        className="n-nav fixed inset-x-0 z-40 mx-auto flex w-[calc(100%-1.5rem)] max-w-md items-center rounded-full bg-n-night p-1.5 shadow-n-float lg:hidden"
      >
        {START.map(tab)}
        <button
          type="button"
          aria-label="Nova transação"
          onClick={() => openTx()}
          className="mx-0.5 grid size-13 shrink-0 place-items-center rounded-full bg-n-accent text-white transition active:scale-90"
        >
          <Plus className="size-7" strokeWidth={2.2} />
        </button>
        {END.map(tab)}
        <button
          type="button"
          onClick={() => more.show(true)}
          aria-haspopup="dialog"
          aria-expanded={more.open}
          className={cn(TAB, inBar ? "text-white/60" : "text-white")}
        >
          <Ellipsis className="size-[22px]" strokeWidth={inBar ? 1.8 : 2.3} />
          Mais
          {!!review.data && (
            <span
              className="absolute right-[calc(50%-1.25rem)] top-1.5 size-2.5 rounded-full bg-n-orange ring-2 ring-n-night"
              aria-label={`${review.data} para revisar`}
            />
          )}
        </button>
      </nav>
      <MoreSheet key={more.key} open={more.open} onClose={more.close} review={review.data ?? 0} />
    </>
  );
}

function MoreSheet({ open, onClose, review }: { open: boolean; onClose: () => void; review: number }) {
  const { hidden, toggle } = useCurrencyVisibility();
  return (
    <Sheet open={open} onClose={onClose} title="Mais">
      <nav aria-label="Outras telas" className="grid grid-cols-3 gap-2">
        {MORE.map((item) => {
          const Icon = item.icon;
          const content = (
            <>
              <Icon className="size-6" strokeWidth={1.8} />
              <span className="text-center leading-tight">{item.label}</span>
              {item === REVIEW && review > 0 && (
                <span className="absolute right-2 top-2 rounded-full bg-n-orange px-1.5 text-[12px] font-semibold leading-5 text-white">
                  {review}
                </span>
              )}
            </>
          );
          const className =
            "relative flex h-24 flex-col items-center justify-center gap-2 rounded-3xl bg-n-sunk px-1 text-[13px] font-medium transition active:scale-[0.97]";
          return (
            <NavLink key={item.href} href={item.href} onClick={onClose} className={className}>
              {content}
            </NavLink>
          );
        })}
      </nav>
      <div className="mt-5 space-y-3">
        <ThemePicker />
        <Toggle label="Esconder valores" checked={hidden} onChange={toggle} />
      </div>
    </Sheet>
  );
}

/* ── Desktop ────────────────────────────────────────────────────────────── */

const SIDE_ITEM =
  "relative flex h-12 shrink-0 items-center gap-3 rounded-full px-4 text-[15px] font-medium transition n-rail:justify-center n-rail:px-0";
const SIDE_COUNT = "ml-auto n-rail:absolute n-rail:right-0 n-rail:top-0";

/** Recolhida (`n-rail:`) mostra só os ícones; os nomes seguem para leitores de tela. */
export function Sidebar({ section }: { section: string }) {
  const review = useProvisionalCount();
  const { due } = useBillAlerts();
  const profile = useProfile();
  const { rail, toggleRail } = useRail();
  return (
    <aside className="fixed inset-y-3 left-3 z-30 hidden w-(--n-side) flex-col overflow-y-auto rounded-[26px] bg-n-card p-3 [scrollbar-width:none] lg:flex">
      <div className="flex items-center gap-2.5 pb-4 pl-3 pt-2 n-rail:flex-col n-rail:pl-0">
        <Logo />
        <span className="min-w-0 flex-1 truncate text-[18px] font-semibold tracking-[-0.03em] n-rail:hidden">
          Feed Level
        </span>
        <IconButton
          label={rail ? "Expandir menu" : "Recolher menu"}
          aria-expanded={!rail}
          onClick={toggleRail}
          className="size-10 text-n-ink-2"
        >
          <PanelLeftClose className="size-5 n-rail:hidden" />
          <PanelLeftOpen className="hidden size-5 n-rail:block" />
        </IconButton>
      </div>
      <nav aria-label="Principal" className="flex flex-col gap-1">
        {SIDE.map((item) => {
          const active = sectionOf(item.href) === tabOf(section);
          const Icon = item.icon;
          const count = item === REVIEW ? review.data : 0;
          return (
            <NavLink
              key={item.href}
              href={item.href}
              title={rail ? item.label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(SIDE_ITEM, active ? "bg-n-solid text-n-on-solid" : "text-n-ink hover:bg-n-sunk")}
            >
              <Icon className="size-5 shrink-0" strokeWidth={1.9} />
              <span className="n-rail:sr-only">{item.label}</span>
              {!!count && (
                <span
                  className={cn(
                    SIDE_COUNT,
                    "rounded-full bg-n-peach px-2 py-0.5 text-[12px] font-semibold text-n-ink n-rail:px-1.5 n-rail:text-[11px]",
                  )}
                >
                  {count}
                </span>
              )}
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={openAlerts}
          title={rail ? "Avisos" : undefined}
          aria-haspopup="dialog"
          className={cn(SIDE_ITEM, "text-left text-n-ink hover:bg-n-sunk")}
        >
          <Bell className="size-5 shrink-0" strokeWidth={1.9} />
          <span className="n-rail:sr-only">Avisos</span>
          <AlertCount value={due.length} className={SIDE_COUNT} />
          {due.length > 0 && <span className="sr-only">, {alertsText(due.length)}</span>}
        </button>
      </nav>
      <button
        type="button"
        onClick={() => openTx()}
        title={rail ? "Nova transação" : undefined}
        className="mt-4 flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-n-accent text-[15px] font-semibold text-white transition hover:bg-n-accent-2 active:scale-[0.98]"
      >
        <Plus className="size-5" />
        <span className="n-rail:sr-only">Nova transação</span>
      </button>
      <div className="mt-auto pt-3">
        <div className="flex items-center rounded-2xl bg-n-sunk py-2 pl-4 pr-1.5 n-rail:flex-col n-rail:p-1">
          <div className="min-w-0 flex-1 n-rail:hidden">
            <p className="truncate text-[14px] font-medium">{profile.data?.name ?? "…"}</p>
            <p className="truncate text-[12px] text-n-ink-2">{profile.data?.email}</p>
          </div>
          <ThemeToggle className="size-9 bg-transparent hover:bg-n-line" />
          <HideToggle className="size-9 bg-transparent hover:bg-n-line" />
        </div>
      </div>
    </aside>
  );
}

/** Três traços nivelando: o "level" do nome. */
function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
      <rect width="32" height="32" rx="10" fill="var(--color-n-accent)" />
      <path d="M9 21v-4M16 21V11M23 21v-7" stroke="white" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}
