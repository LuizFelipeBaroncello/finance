import { describe, expect, it } from "vitest";
import { NO_CATEGORY } from "../_lib/stats";
import type { Tx } from "../_lib/types";
import { NO_FILTER, matches, type Filter } from "./tx-filter";

const ESSENTIAL = 1;
const FUN = 2;
const [RENT, MARKET, CINEMA, LOOSE] = [10, 11, 20, 30];
const macros = new Map([
  [RENT, ESSENTIAL],
  [MARKET, ESSENTIAL],
  [CINEMA, FUN],
]);
const macroOf = (id: number) => macros.get(id) ?? null;

const tx = (id: number, categoryIds: number[]): Tx => ({
  id,
  accountId: 1,
  date: "2026-12-01",
  description: "",
  amount: 10,
  signed: -10,
  type: "debit",
  categoryIds,
});
const txs = [tx(1, [RENT]), tx(2, [MARKET]), tx(3, [CINEMA]), tx(4, [LOOSE]), tx(5, [])];
const shown = (filter: Partial<Filter>) =>
  txs.filter((t) => matches(t, { ...NO_FILTER, ...filter }, macroOf)).map((t) => t.id);

describe("matches", () => {
  it("sem macro nem categoria mostra tudo", () => {
    expect(shown({})).toEqual([1, 2, 3, 4, 5]);
    expect(shown({ mode: "exclude" })).toEqual([1, 2, 3, 4, 5]);
  });

  it("macro traz todas as categorias dela", () => {
    expect(shown({ macros: [ESSENTIAL] })).toEqual([1, 2]);
    expect(shown({ macros: [ESSENTIAL], mode: "exclude" })).toEqual([3, 4, 5]);
  });

  it("macro e categoria se somam", () => {
    expect(shown({ macros: [FUN], categories: [RENT] })).toEqual([1, 3]);
    expect(shown({ macros: [FUN], categories: [RENT], mode: "exclude" })).toEqual([2, 4, 5]);
  });

  it("sem macro reúne categoria solta e transação sem categoria", () => {
    expect(shown({ macros: [NO_CATEGORY] })).toEqual([4, 5]);
    expect(shown({ categories: [NO_CATEGORY] })).toEqual([5]);
  });
});
