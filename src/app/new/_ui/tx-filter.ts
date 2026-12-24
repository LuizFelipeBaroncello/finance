"use client";

import { NO_CATEGORY } from "../_lib/stats";
import type { Kind, Tx } from "../_lib/types";
import { go } from "./router";
import { createStore } from "./store";

export type Filter = {
  kind: Kind | "all";
  accounts: number[];
  categories: number[];
  /** Mostra só as categorias escolhidas ou tudo menos elas. */
  mode: "include" | "exclude";
};

export const NO_FILTER: Filter = { kind: "all", accounts: [], categories: [], mode: "include" };

// Fora do componente para o filtro sobreviver a uma ida a outra tela.
export const filterStore = createStore<Filter>(NO_FILTER);
export const searchStore = createStore("");

export function matches(tx: Tx, filter: Filter) {
  if (filter.kind !== "all" && tx.type !== filter.kind) return false;
  if (filter.accounts.length > 0 && !filter.accounts.includes(tx.accountId)) return false;
  if (filter.categories.length > 0) {
    const ids = tx.categoryIds.length ? tx.categoryIds : [NO_CATEGORY];
    const hit = ids.some((id) => filter.categories.includes(id));
    if (hit !== (filter.mode === "include")) return false;
  }
  return true;
}

/** Abre o extrato já filtrado (a partir de análises e metas). */
export function openStatement(filter: Partial<Filter>) {
  searchStore.set("");
  filterStore.set({ ...NO_FILTER, ...filter });
  go("/new/extrato");
}
