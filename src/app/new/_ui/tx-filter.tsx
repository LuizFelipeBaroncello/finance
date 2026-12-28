"use client";

import { parsePeriod, periodParam, type Period } from "../_lib/periods";
import { NO_CATEGORY } from "../_lib/stats";
import type { Kind, Tx } from "../_lib/types";
import { cn } from "@/lib/utils";
import { periodStore } from "./page";
import { go } from "./router";
import { createStore } from "./store";

export type Filter = {
  kind: Kind | "all";
  accounts: number[];
  categories: number[];
  /** Macros inteiras, somadas às categorias; NO_CATEGORY é o que não tem macro. */
  macros: number[];
  /** Mostra só as macros e categorias escolhidas ou tudo menos elas. */
  mode: "include" | "exclude";
};

export const NO_FILTER: Filter = {
  kind: "all",
  accounts: [],
  categories: [],
  macros: [],
  mode: "include",
};

// Fora do componente para o filtro sobreviver a uma ida a outra tela.
export const filterStore = createStore<Filter>(NO_FILTER);
export const searchStore = createStore("");

export function matches(tx: Tx, filter: Filter, macroOf: (categoryId: number) => number | null) {
  if (filter.kind !== "all" && tx.type !== filter.kind) return false;
  if (filter.accounts.length > 0 && !filter.accounts.includes(tx.accountId)) return false;
  if (filter.categories.length > 0 || filter.macros.length > 0) {
    const ids = tx.categoryIds.length ? tx.categoryIds : [NO_CATEGORY];
    const hit = ids.some(
      (id) => filter.categories.includes(id) || filter.macros.includes(macroOf(id) ?? NO_CATEGORY),
    );
    if (hit !== (filter.mode === "include")) return false;
  }
  return true;
}

/* ── Links para o extrato ───────────────────────────────────────────────── */

/** O recorte que explica um número: filtro e, se dado, o período exato. */
export type StatementTarget = Partial<Filter> & { period?: Period };

const PATH = "/new/extrato";
const KINDS: Kind[] = ["debit", "credit", "transfer"];

/**
 * Endereço completo do recorte, para abrir em outra aba ou copiar. Dentro do app
 * o clique usa `openStatement`, sem passar pela URL.
 */
function statementHref({ period, kind, accounts, categories, macros, mode }: StatementTarget) {
  const q = new URLSearchParams();
  if (period) q.set("periodo", periodParam(period));
  if (kind && kind !== "all") q.set("tipo", kind);
  if (accounts?.length) q.set("contas", accounts.join("."));
  if (categories?.length) q.set("categorias", categories.join("."));
  if (macros?.length) q.set("macros", macros.join("."));
  if (mode === "exclude") q.set("menos", "1");
  return `${PATH}?${q}`;
}

/** Aplica o recorte que veio no endereço e o limpa, para não valer de novo ao recarregar. */
export function applyStatementQuery() {
  const q = new URLSearchParams(window.location.search);
  if (![...q.keys()].some((k) => ["periodo", "tipo", "contas", "categorias", "macros"].includes(k))) return;
  const ids = (key: string) =>
    (q.get(key) ?? "").split(".").filter((s) => /^\d+$/.test(s)).map(Number);
  const period = parsePeriod(q.get("periodo"));
  if (period) periodStore.set(period);
  searchStore.set("");
  filterStore.set({
    kind: KINDS.find((k) => k === q.get("tipo")) ?? "all",
    accounts: ids("contas"),
    categories: ids("categorias"),
    macros: ids("macros"),
    mode: q.get("menos") === "1" ? "exclude" : "include",
  });
  window.history.replaceState(null, "", PATH);
}

/** Abre o extrato já filtrado (a partir de análises e metas). */
export function openStatement({ period, ...filter }: StatementTarget) {
  if (period) {
    // O período é compartilhado entre as telas: guarda o de agora nesta entrada
    // do histórico para o "voltar" reencontrar a análise como estava.
    window.history.replaceState({ ...window.history.state, flPeriod: periodStore.get() }, "");
    periodStore.set(period);
  }
  searchStore.set("");
  filterStore.set({ ...NO_FILTER, ...filter });
  go(PATH);
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => {
    if (e.state && "flPeriod" in e.state) periodStore.set(e.state.flPeriod);
  });
}

/** Valor que leva às transações que o formam. */
export function StatementLink({
  to,
  className,
  children,
  ...props
}: { to: StatementTarget } & Omit<React.ComponentProps<"a">, "href" | "onClick">) {
  return (
    <a
      href={statementHref(to)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        openStatement(to);
      }}
      className={cn("underline-offset-2 hover:underline", className)}
      {...props}
    >
      {children}
    </a>
  );
}
