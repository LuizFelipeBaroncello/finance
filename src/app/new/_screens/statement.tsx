"use client";

import { useDeferredValue, useLayoutEffect, useMemo, useState } from "react";
import { Inbox, Plus, Search, SlidersHorizontal, Upload, X } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { normalizeText } from "@/lib/transactions/rules";
import { useLookups, useProvisionalCount, useTransactions } from "../_data/queries";
import { dayTitle, periodRange } from "../_lib/periods";
import { NO_CATEGORY, groupByDay, totals } from "../_lib/stats";
import type { Kind } from "../_lib/types";
import { Dot, macroColor } from "../_ui/category";
import { CategoryPicker } from "../_ui/category-picker";
import {
  Button,
  Card,
  Chip,
  Empty,
  Gate,
  IconButton,
  Money,
  Segmented,
  Skeleton,
  TextInput,
} from "../_ui/kit";
import { PageHeader, PeriodNav, usePeriod } from "../_ui/page";
import { NavLink, go } from "../_ui/router";
import { Sheet, useSheet } from "../_ui/sheet";
import {
  NO_FILTER,
  applyStatementQuery,
  filterStore,
  matches,
  searchStore,
  type Filter,
} from "../_ui/tx-filter";
import { TxRow, type Lookups } from "../_ui/tx-row";
import { openTx } from "../_ui/tx-sheet";

export default function StatementScreen() {
  const today = todayInAppTz();
  const [period, setPeriod] = usePeriod();
  const range = periodRange(period);
  const tx = useTransactions(range);
  const lookups = useLookups();
  const review = useProvisionalCount();
  const filter = filterStore.use();
  const search = searchStore.use();
  const deferredSearch = useDeferredValue(search);
  const [filtering, setFiltering] = useState(false);
  useLayoutEffect(applyStatementQuery, []);

  const list = useMemo(() => {
    const text = normalizeText(deferredSearch);
    return tx.txs.filter((t) => {
      if (!matches(t, filter, lookups.macroOf)) return false;
      if (!text) return true;
      const haystack = [
        t.description,
        ...t.categoryIds.map((id) => lookups.category.get(id)?.name ?? ""),
        lookups.account.get(t.accountId)?.name ?? "",
        t.amount.toFixed(2).replace(".", ","),
      ].join(" ");
      return normalizeText(haystack).includes(text);
    });
  }, [tx.txs, filter, deferredSearch, lookups]);

  const sum = useMemo(() => totals(list), [list]);
  const days = useMemo(() => groupByDay(list), [list]);
  const active =
    (filter.kind !== "all" ? 1 : 0) +
    filter.accounts.length +
    filter.macros.length +
    filter.categories.length;

  return (
    <>
      <PageHeader title="Extrato" />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-4">
        <div className="flex flex-col gap-3 lg:sticky lg:top-5 lg:order-2 lg:gap-4">
          <PeriodNav period={period} onChange={setPeriod} />
          <Card className="grid grid-cols-3 gap-2 p-4 lg:grid-cols-1 lg:gap-3 lg:p-5">
            <Total label="Entrou" value={sum.in} className="text-n-good" />
            <Total label="Saiu" value={sum.out} />
            <Total label="Sobrou" value={sum.net} />
          </Card>
          {!!review.data && (
            <NavLink
              href="/new/revisar"
              className="flex h-12 items-center gap-3 rounded-full bg-n-lilac px-5 text-[15px] font-medium"
            >
              <Inbox className="size-5" />
              {review.data} para revisar
              <span className="ml-auto font-semibold">Abrir</span>
            </NavLink>
          )}
          <div className="hidden flex-col gap-2 lg:flex">
            <Button tone="soft" className="bg-n-card" onClick={() => go("/new/importar")}>
              <Upload className="size-4" /> Importar extrato
            </Button>
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-3 flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-n-ink-2" />
              <TextInput
                type="search"
                value={search}
                onChange={(e) => searchStore.set(e.target.value)}
                placeholder="Buscar transação"
                aria-label="Buscar no extrato"
                enterKeyHint="search"
                className="rounded-full bg-n-card pl-11 [&::-webkit-search-cancel-button]:hidden"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => searchStore.set("")}
                  className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center text-n-ink-2"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <IconButton
              label={active ? `Filtros (${active} ativos)` : "Filtros"}
              onClick={() => setFiltering(true)}
              className={active ? "size-12 bg-n-solid text-n-on-solid hover:bg-n-solid-2" : "size-12"}
            >
              <SlidersHorizontal className="size-5" />
            </IconButton>
            <IconButton label="Importar" onClick={() => go("/new/importar")} className="size-12 lg:hidden">
              <Upload className="size-5" />
            </IconButton>
          </div>

          {active > 0 && (
            <div className="n-scroll-x -mx-4 mb-3 flex gap-2 px-4">
              <ActiveFilters filter={filter} lookups={lookups} />
            </div>
          )}

          <Gate on={[tx, ...lookups.queries]} fallback={<Skeleton className="h-[32rem]" />}>
            {days.length === 0 ? (
              <Card>
                <Empty
                  title={active || search ? "Nada com esses filtros" : "Nenhuma transação no período"}
                  action={
                    active || search ? (
                      <Button
                        tone="soft"
                        onClick={() => {
                          filterStore.set(NO_FILTER);
                          searchStore.set("");
                        }}
                      >
                        Limpar filtros
                      </Button>
                    ) : (
                      <Button onClick={() => openTx()}>
                        <Plus className="size-4" /> Lançar transação
                      </Button>
                    )
                  }
                />
              </Card>
            ) : (
              <div className="space-y-3">
                {days.map((d) => (
                  <Card
                    key={d.date}
                    className="px-5 pb-2 pt-4 [contain-intrinsic-size:auto_200px] [content-visibility:auto]"
                  >
                    <div className="mb-1 flex items-baseline justify-between gap-3 text-[14px] text-n-ink-2">
                      <h2 className="truncate font-medium">{dayTitle(d.date, today)}</h2>
                      {d.items.length > 1 && <Money value={d.net} />}
                    </div>
                    {d.items.map((t) => (
                      <TxRow key={t.id} tx={t} lookups={lookups} />
                    ))}
                  </Card>
                ))}
              </div>
            )}
          </Gate>
        </div>
      </div>

      <FilterSheet open={filtering} onClose={() => setFiltering(false)} filter={filter} />
    </>
  );
}

function Total({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="min-w-0 lg:flex lg:items-baseline lg:justify-between">
      <p className="text-[13px] text-n-ink-2">{label}</p>
      <Money
        value={value}
        className={`block truncate text-[clamp(12px,3.8vw,15px)] font-semibold tracking-[-0.02em] lg:text-[17px] ${className ?? ""}`}
      />
    </div>
  );
}

const KIND_LABEL: Record<Kind, string> = {
  debit: "Despesas",
  credit: "Receitas",
  transfer: "Transferências",
};

const macroName = (lookups: Lookups, id: number) =>
  id === NO_CATEGORY ? "Sem macro" : (lookups.macros.find((m) => m.id === id)?.name ?? "Macro");

function ActiveFilters({ filter, lookups }: { filter: Filter; lookups: Lookups }) {
  const set = (p: Partial<Filter>) => filterStore.set({ ...filter, ...p });
  const chip = (key: string, label: string, clear: () => void) => (
    <Chip key={key} className="h-9 bg-n-card pr-3" onClick={clear} aria-label={`Remover filtro ${label}`}>
      {label} <X className="size-3.5" />
    </Chip>
  );
  return (
    <>
      {filter.kind !== "all" &&
        chip("kind", KIND_LABEL[filter.kind], () => set({ kind: "all" }))}
      {filter.accounts.map((id) =>
        chip(`a${id}`, lookups.account.get(id)?.name ?? "Conta", () =>
          set({ accounts: filter.accounts.filter((a) => a !== id) }),
        ),
      )}
      {filter.macros.map((id) =>
        chip(
          `m${id}`,
          filter.mode === "include"
            ? macroName(lookups, id)
            : id === NO_CATEGORY
              ? "Com macro"
              : `Sem ${macroName(lookups, id)}`,
          () => set({ macros: filter.macros.filter((m) => m !== id) }),
        ),
      )}
      {filter.categories.map((id) =>
        chip(
          `c${id}`,
          `${filter.mode === "exclude" ? "Sem " : ""}${lookups.category.get(id)?.name ?? "Sem categoria"}`,
          () => set({ categories: filter.categories.filter((c) => c !== id) }),
        ),
      )}
    </>
  );
}

function FilterSheet({
  open,
  onClose,
  filter,
}: {
  open: boolean;
  onClose: () => void;
  filter: Filter;
}) {
  const lookups = useLookups();
  const picker = useSheet();
  const set = (p: Partial<Filter>) => filterStore.set({ ...filter, ...p });
  const toggle = (list: number[], id: number) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  // Só as macros que têm categoria do tipo escolhido; as já marcadas ficam para poder desmarcar.
  const macros = [...lookups.macros.map((m) => m.id), NO_CATEGORY].filter(
    (id) =>
      id === NO_CATEGORY ||
      filter.macros.includes(id) ||
      lookups.categories.some(
        (c) => c.macroId === id && (filter.kind === "all" || c.type === filter.kind),
      ),
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtros"
      footer={
        <div className="flex gap-2">
          <Button tone="ghost" className="h-13" onClick={() => filterStore.set(NO_FILTER)}>
            Limpar
          </Button>
          <Button size="lg" className="min-w-0 flex-1" onClick={onClose}>
            Ver resultados
          </Button>
        </div>
      }
    >
      <div className="space-y-6 pt-1">
        <div className="space-y-2">
          <p className="text-[14px] font-medium text-n-ink-2">Tipo</p>
          <div className="flex flex-wrap gap-2">
            <Chip active={filter.kind === "all"} onClick={() => set({ kind: "all" })}>
              Tudo
            </Chip>
            {(["debit", "credit", "transfer"] as const).map((k) => (
              <Chip key={k} active={filter.kind === k} onClick={() => set({ kind: k })}>
                {KIND_LABEL[k]}
              </Chip>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-[14px] font-medium text-n-ink-2">Contas</p>
          <div className="flex flex-wrap gap-2">
            {lookups.accounts.map((a) => (
              <Chip
                key={a.id}
                active={filter.accounts.includes(a.id)}
                onClick={() => set({ accounts: toggle(filter.accounts, a.id) })}
              >
                {a.name}
              </Chip>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-[14px] font-medium text-n-ink-2">Macros e categorias</p>
          <Segmented
            onCard
            label="Como usar as macros e categorias"
            value={filter.mode}
            onChange={(mode) => set({ mode })}
            options={[
              { value: "include", label: "Só estas" },
              { value: "exclude", label: "Menos estas" },
            ]}
          />
          <div role="group" aria-label="Macros" className="flex flex-wrap gap-2 pt-1">
            {macros.map((id) => (
              <Chip
                key={id}
                active={filter.macros.includes(id)}
                onClick={() => set({ macros: toggle(filter.macros, id) })}
              >
                <Dot color={macroColor(lookups.macroIndex.get(id))} /> {macroName(lookups, id)}
              </Chip>
            ))}
          </div>
          <div role="group" aria-label="Categorias" className="flex flex-wrap gap-2 pt-1">
            <Chip
              active={filter.categories.includes(NO_CATEGORY)}
              onClick={() => set({ categories: toggle(filter.categories, NO_CATEGORY) })}
            >
              Sem categoria
            </Chip>
            {filter.categories
              .filter((id) => id !== NO_CATEGORY)
              .map((id) => (
                <Chip
                  key={id}
                  active
                  onClick={() => set({ categories: toggle(filter.categories, id) })}
                >
                  {lookups.category.get(id)?.name ?? `#${id}`} <X className="size-3.5" />
                </Chip>
              ))}
            <Chip onClick={() => picker.show(true)}>
              <Plus className="size-4" /> Escolher
            </Chip>
          </div>
        </div>
      </div>
      <CategoryPicker
        key={picker.key}
        open={picker.open}
        onClose={picker.close}
        kind={filter.kind === "all" ? undefined : filter.kind}
        selected={[]}
        onChange={([id]) => set({ categories: [...new Set([...filter.categories, id])] })}
      />
    </Sheet>
  );
}
