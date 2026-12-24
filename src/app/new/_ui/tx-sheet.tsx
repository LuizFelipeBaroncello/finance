"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { todayInAppTz } from "@/lib/dates";
import { findMatchingRule, sortRules } from "@/lib/transactions/rules";
import { deleteTx, saveTx, useSave, type TxDraft } from "../_data/mutations";
import { keys, txYearQuery, useLookups, useRules } from "../_data/queries";
import { centsFromInput, formatAmount } from "../_lib/money";
import { addDays } from "../_lib/periods";
import type { Kind, Tx } from "../_lib/types";
import { CategoryPicker } from "./category-picker";
import { Button, Chip, ConfirmButton, Field, Segmented, Select, TextInput } from "./kit";
import { Sheet, useSheet } from "./sheet";
import { createStore } from "./store";

type State = { open: boolean; key: number; tx: Tx | null };

const store = createStore<State>({ open: false, key: 0, tx: null });

/** Abre o lançamento: vazio para uma transação nova, preenchido para editar. */
export function openTx(tx: Tx | null = null) {
  store.set((s) => ({ open: true, key: s.key + 1, tx }));
}

const KINDS: { value: Kind; label: string }[] = [
  { value: "debit", label: "Despesa" },
  { value: "credit", label: "Receita" },
  { value: "transfer", label: "Transferência" },
];

export function TxSheetHost() {
  const { open, key, tx } = store.use();
  // `key` recria o formulário a cada abertura, sem sobras do lançamento anterior.
  return key === 0 ? null : (
    <TxSheet
      key={key}
      open={open}
      tx={tx}
      onClose={() => store.set((s) => ({ ...s, open: false }))}
      // A folha fecha antes da rede responder; se falhar, volta com o que foi digitado.
      onFail={() => store.set((s) => (s.key === key ? { ...s, open: true } : s))}
    />
  );
}

function TxSheet({
  open,
  tx,
  onClose,
  onFail,
}: {
  open: boolean;
  tx: Tx | null;
  onClose: () => void;
  onFail: () => void;
}) {
  const today = todayInAppTz();
  const lookups = useLookups();
  const rules = useRules();
  const recent = useQuery(txYearQuery(Number(today.slice(0, 4))));
  const { run, pending } = useSave();
  const picker = useSheet();

  const [draft, setDraft] = useState<Omit<TxDraft, "accountId"> & { accountId: number | null }>(
    () => ({
      id: tx?.id ?? null,
      accountId: tx?.accountId ?? null,
      date: tx?.date ?? today,
      description: tx?.description ?? "",
      amount: tx?.amount ?? 0,
      type: tx?.type ?? "debit",
      categoryIds: tx?.categoryIds ?? [],
    }),
  );
  const patch = (p: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...p }));

  // Conta mais recente como padrão: quase sempre é a mesma do último lançamento.
  const accountId =
    draft.accountId ?? recent.data?.[0]?.accountId ?? lookups.accounts[0]?.id ?? null;

  const sortedRules = useMemo(() => sortRules(rules.data ?? []), [rules.data]);
  const suggestions = useMemo(() => {
    const ids: number[] = [...draft.categoryIds];
    const rule = draft.description.trim() ? findMatchingRule(draft.description, sortedRules) : null;
    if (rule) ids.push(rule.category_id);
    const usage = new Map<number, number>();
    for (const t of (recent.data ?? []).slice(0, 400)) {
      if (t.type === draft.type) t.categoryIds.forEach((id) => usage.set(id, (usage.get(id) ?? 0) + 1));
    }
    ids.push(...[...usage].sort((a, b) => b[1] - a[1]).map(([id]) => id));
    return [...new Set(ids)]
      .filter((id) => lookups.category.get(id)?.type === draft.type)
      .slice(0, 6);
  }, [draft.categoryIds, draft.description, draft.type, sortedRules, recent.data, lookups.category]);

  const problem =
    draft.amount <= 0
      ? "Informe o valor"
      : !draft.description.trim()
        ? "Informe a descrição"
        : !draft.date
          ? "Informe a data"
          : accountId === null
            ? "Cadastre uma conta primeiro"
            : null;

  async function save() {
    if (problem || accountId === null) return;
    onClose();
    const saved = await run((qc) => saveTx(qc, { ...draft, accountId }, tx), {
      invalidate: [keys.tx],
      done: tx ? "Alterações salvas" : "Transação lançada",
    });
    if (!saved) onFail();
  }

  async function remove() {
    if (!tx) return;
    onClose();
    await run((qc) => deleteTx(qc, tx.id), { invalidate: [keys.tx], done: "Transação excluída" });
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={tx ? "Editar transação" : "Nova transação"}
      footer={
        <div className="flex gap-2">
          {tx && (
            <ConfirmButton className="h-13" confirm="Excluir mesmo?" onConfirm={remove}>
              Excluir
            </ConfirmButton>
          )}
          <Button size="lg" tone="accent" disabled={!!problem || pending} onClick={save} className="min-w-0 flex-1">
            {problem ?? (tx ? "Salvar" : "Lançar")}
          </Button>
        </div>
      }
    >
      <Segmented
        onCard
        label="Tipo"
        value={draft.type}
        onChange={(type) => patch({ type, categoryIds: [] })}
        options={KINDS}
      />

      <label className="my-4 flex h-16 items-baseline justify-center gap-2 pt-1">
        <span className="text-[22px] font-medium text-n-ink-2">R$</span>
        <input
          aria-label="Valor"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0,00"
          value={draft.amount ? formatAmount(draft.amount) : ""}
          onChange={(e) => patch({ amount: centsFromInput(e.target.value) })}
          className="min-w-[4ch] max-w-full bg-transparent text-center font-semibold tracking-[-0.035em] outline-none [field-sizing:content] placeholder:text-n-ink-3"
          style={{ fontSize: 46, lineHeight: 1.1 }}
        />
      </label>

      <div className="space-y-5">
        <Field label="Descrição">
          {(id) => (
            <TextInput
              id={id}
              value={draft.description}
              onChange={(e) => patch({ description: e.target.value })}
              placeholder="Ex.: Supermercado"
              enterKeyHint="done"
            />
          )}
        </Field>

        {draft.type !== "transfer" && (
          <div className="space-y-1.5">
            <p className="text-[14px] font-medium text-n-ink-2">Categoria</p>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((id) => (
                <Chip
                  key={id}
                  active={draft.categoryIds.includes(id)}
                  onClick={() =>
                    patch({ categoryIds: draft.categoryIds.includes(id) ? [] : [id] })
                  }
                >
                  {lookups.category.get(id)?.name}
                </Chip>
              ))}
              <Chip onClick={() => picker.show(true)}>
                Todas <ChevronRight className="size-4" />
              </Chip>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <p className="text-[14px] font-medium text-n-ink-2">Data</p>
          <div className="flex gap-2">
            <Chip className="h-12" active={draft.date === today} onClick={() => patch({ date: today })}>
              Hoje
            </Chip>
            <Chip
              className="h-12"
              active={draft.date === addDays(today, -1)}
              onClick={() => patch({ date: addDays(today, -1) })}
            >
              Ontem
            </Chip>
            <TextInput
              type="date"
              aria-label="Outra data"
              value={draft.date}
              onChange={(e) => patch({ date: e.target.value })}
            />
          </div>
        </div>

        <Field label="Conta">
          {(id) => (
            <Select
              id={id}
              value={accountId === null ? "" : String(accountId)}
              onChange={(e) => patch({ accountId: Number(e.target.value) })}
              options={lookups.accounts.map((a) => ({ value: String(a.id), label: a.name }))}
            />
          )}
        </Field>
      </div>

      <CategoryPicker
        key={picker.key}
        open={picker.open}
        onClose={picker.close}
        kind={draft.type}
        selected={draft.categoryIds}
        onChange={(categoryIds) => patch({ categoryIds })}
        allowMany
      />
    </Sheet>
  );
}
