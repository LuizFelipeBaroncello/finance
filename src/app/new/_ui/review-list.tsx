"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight, RotateCcw, Trash2, Wand2 } from "lucide-react";
import type { ClassifiedRow, TransactionKind } from "@/lib/transactions/types";
import { cn } from "@/lib/utils";
import { saveRule, useSave } from "../_data/mutations";
import { keys } from "../_data/queries";
import { fullDate } from "../_lib/periods";
import { rowState } from "../_lib/review";
import { CategoryTile } from "./category";
import { CategoryPicker } from "./category-picker";
import { Button, Chip, Field, IconButton, Money, Segmented, Tag, TextInput } from "./kit";
import { Sheet, useSheet } from "./sheet";
import { categoryColor, type Lookups } from "./tx-row";

/** Linha em revisão, vinda do Pluggy (provisória) ou de um arquivo. */
export type ReviewRow = ClassifiedRow & { noCategoryOk?: boolean };

const KINDS: { value: TransactionKind; label: string }[] = [
  { value: "debit", label: "Despesa" },
  { value: "credit", label: "Receita" },
  { value: "transfer", label: "Transferência" },
];

/**
 * Cartão de revisão. A decisão comum (categoria) fica a um toque; data,
 * descrição, tipo e regra ficam atrás do toque no título.
 */
export function ReviewItem({
  row,
  account,
  lookups,
  onChange,
  onRule,
  error,
}: {
  row: ReviewRow;
  account?: string;
  lookups: Lookups;
  onChange: (patch: Partial<ReviewRow>) => void;
  /** Chamado depois de criar uma regra, para reclassificar as outras linhas. */
  onRule: (pattern: string, categoryId: number) => void;
  error?: string;
}) {
  const picker = useSheet();
  const editor = useSheet();
  const state = rowState(row);
  const transfer = row.suggestedType === "transfer";
  const category =
    row.suggestedCategoryId === null ? null : lookups.category.get(row.suggestedCategoryId);

  return (
    <div className={cn("py-3.5", state === "discard" && "opacity-55")}>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => editor.show(true)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <CategoryTile
            name={category?.name ?? null}
            transfer={transfer}
            color={categoryColor(lookups, category?.id)}
          />
          <span className="min-w-0 flex-1">
            <span
              className={cn(
                "block truncate text-[16px] font-medium",
                state === "discard" && "line-through",
              )}
            >
              {row.description}
            </span>
            <span className="block truncate text-[13px] text-n-ink-2">
              {fullDate(row.date)}
              {account && ` · ${account}`}
            </span>
          </span>
        </button>
        <span
          className={cn(
            "shrink-0 text-[16px] font-medium",
            row.suggestedType === "credit" && "text-n-good",
          )}
        >
          {row.suggestedType === "credit" && "+"}
          <Money value={row.amount} />
        </span>
      </div>

      <div className="mt-2.5 flex items-center gap-2 pl-14">
        {state === "discard" ? (
          <>
            <Tag tone="peach">{row.duplicate ? "Já existe, será descartada" : "Será descartada"}</Tag>
            <Button
              tone="ghost"
              size="sm"
              className="ml-auto h-10"
              onClick={() => onChange({ ignored: false })}
            >
              <RotateCcw className="size-4" /> Manter
            </Button>
          </>
        ) : (
          <>
            {transfer ? (
              <Tag tone="sky">Transferência</Tag>
            ) : (
              <button
                type="button"
                onClick={() => picker.show(true)}
                className={cn(
                  "inline-flex h-10 min-w-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium transition active:scale-[0.97]",
                  state === "pending" ? "bg-n-solid text-n-on-solid" : "bg-n-sunk hover:bg-n-line",
                )}
              >
                <span className="truncate">
                  {category?.name ?? (row.noCategoryOk ? "Sem categoria" : "Escolher categoria")}
                </span>
                <ChevronRight className="size-4 shrink-0" />
              </button>
            )}
            {state === "ready" && row.reason !== "unclassified" && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[13px] text-n-ink-2">
                <Check className="size-3.5 text-n-good" strokeWidth={3} /> automático
              </span>
            )}
            <IconButton
              label="Descartar"
              className="ml-auto size-10 text-n-ink-2"
              onClick={() => onChange({ ignored: true })}
            >
              <Trash2 className="size-[18px]" />
            </IconButton>
          </>
        )}
      </div>
      {error && <p className="mt-2 pl-14 text-[14px] font-medium text-n-bad">{error}</p>}

      {/* Só existem depois do 1º toque: a revisão pode ter centenas de linhas. */}
      {picker.key > 0 && (
        <CategoryPicker
          key={picker.key}
          open={picker.open}
          onClose={picker.close}
          kind={row.suggestedType}
          selected={row.suggestedCategoryId === null ? [] : [row.suggestedCategoryId]}
          onChange={([id]) => onChange({ suggestedCategoryId: id, noCategoryOk: false })}
        />
      )}
      {editor.key > 0 && (
        <EditRow
          key={`edit-${editor.key}`}
          open={editor.open}
          onClose={editor.close}
          row={row}
          categoryName={category?.name}
          onChange={onChange}
          onRule={onRule}
        />
      )}
    </div>
  );
}

function EditRow({
  open,
  onClose,
  row,
  categoryName,
  onChange,
  onRule,
}: {
  open: boolean;
  onClose: () => void;
  row: ReviewRow;
  categoryName?: string;
  onChange: (patch: Partial<ReviewRow>) => void;
  onRule: (pattern: string, categoryId: number) => void;
}) {
  const [pattern, setPattern] = useState(row.description);
  const { run, pending } = useSave();
  const categoryId = row.suggestedCategoryId;

  async function createRule() {
    if (categoryId === null) return;
    const text = pattern.trim();
    const saved = await run((qc) => saveRule(qc, { pattern: text, categoryId }), {
      invalidate: [keys.rules],
      done: "Regra criada",
    });
    if (saved) {
      onRule(text, categoryId);
      onClose();
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Detalhes"
      footer={
        <Button size="lg" onClick={onClose}>
          Pronto
        </Button>
      }
    >
      <div className="space-y-5 pt-1">
        <Segmented
          onCard
          label="Tipo"
          value={row.suggestedType}
          onChange={(suggestedType) => onChange({ suggestedType, suggestedCategoryId: null })}
          options={KINDS}
        />
        <Field label="Descrição">
          {(id) => (
            <TextInput
              id={id}
              value={row.description}
              onChange={(e) => onChange({ description: e.target.value })}
            />
          )}
        </Field>
        <Field label="Data">
          {(id) => (
            <TextInput
              id={id}
              type="date"
              value={row.date}
              onChange={(e) => e.target.value && onChange({ date: e.target.value })}
            />
          )}
        </Field>
        {row.suggestedType !== "transfer" && categoryId === null && (
          <Chip
            active={!!row.noCategoryOk}
            onClick={() => onChange({ noCategoryOk: !row.noCategoryOk })}
          >
            Confirmar sem categoria
          </Chip>
        )}
        {categoryId !== null && row.reason !== "rule" && (
          <div className="space-y-3 rounded-3xl bg-n-accent-soft p-4">
            <div>
              <p className="flex items-center gap-2 text-[16px] font-semibold">
                <Wand2 className="size-4" /> Sempre usar {categoryName}
              </p>
              <p className="mt-0.5 text-[14px] text-n-ink-2">
                Vale para descrições que contêm este texto. Deixe só a parte que se repete.
              </p>
            </div>
            <TextInput
              aria-label="Texto da regra"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              className="bg-n-card"
            />
            <Button tone="accent" disabled={pending || !pattern.trim()} onClick={createRule}>
              Criar regra
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Barra de ação fixa das telas de revisão, acima da navegação. */
export function ReviewBar({
  ready,
  discard,
  pendingCount,
  busy,
  onConfirm,
  verb,
  pendingFate,
}: {
  ready: number;
  discard: number;
  pendingCount: number;
  busy: boolean;
  onConfirm: () => void;
  verb: string;
  /** O que acontece com as linhas sem categoria. */
  pendingFate: string;
}) {
  const parts = [
    ready > 0 && `${verb} ${ready}`,
    discard > 0 && `${ready > 0 ? "descartar" : "Descartar"} ${discard}`,
  ].filter(Boolean);
  // Fora do <main>: a animação de entrada dele deslocaria um elemento fixo.
  return createPortal(
    <div className="n-above-nav pointer-events-none fixed inset-x-0 z-30 px-4 lg:pl-[calc(var(--n-side)+2rem)]">
      <div className="pointer-events-auto mx-auto flex max-w-md flex-col items-center gap-2 rounded-[30px] bg-n-card p-2 shadow-n-float">
        {pendingCount > 0 && (
          <p className="pt-1 text-[13px] text-n-ink-2">
            {pendingCount === 1 ? "1 ainda sem categoria fica" : `${pendingCount} ainda sem categoria ficam`}{" "}
            {pendingFate}
          </p>
        )}
        <Button size="lg" tone="accent" disabled={busy || parts.length === 0} onClick={onConfirm}>
          {busy ? "Salvando…" : parts.join(" e ") || "Escolha as categorias"}
        </Button>
      </div>
    </div>,
    document.getElementById("new-portal") ?? document.body,
  );
}
