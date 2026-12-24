"use client";

import type { useLookups } from "../_data/queries";
import type { Tx } from "../_lib/types";
import { CategoryTile, macroColor } from "./category";
import { Money, Row } from "./kit";
import { openTx } from "./tx-sheet";

export type Lookups = ReturnType<typeof useLookups>;

export function categoryColor(lookups: Lookups, categoryId: number | undefined) {
  const macro = categoryId === undefined ? null : lookups.macroOf(categoryId);
  return macroColor(macro === null ? undefined : lookups.macroIndex.get(macro));
}

/** Uma transação em lista: tocar abre a edição. */
export function TxRow({ tx, lookups, showDate }: { tx: Tx; lookups: Lookups; showDate?: string }) {
  const names = tx.categoryIds.map((id) => lookups.category.get(id)?.name ?? `#${id}`);
  const account = lookups.account.get(tx.accountId)?.name ?? "Conta";
  const transfer = tx.type === "transfer";
  const label = transfer ? "Transferência" : names.join(", ") || "Sem categoria";
  return (
    <Row
      icon={
        <CategoryTile
          name={names[0] ?? null}
          transfer={transfer}
          color={categoryColor(lookups, tx.categoryIds[0])}
        />
      }
      title={tx.description}
      detail={
        <>
          {showDate && `${showDate} · `}
          <span className={!transfer && names.length === 0 ? "font-medium text-n-warn" : undefined}>
            {label}
          </span>
          {` · ${account}`}
        </>
      }
      value={
        <span
          className={
            tx.type === "credit" ? "text-n-good" : transfer ? "text-n-ink-2" : undefined
          }
        >
          {tx.type === "credit" && "+"}
          <Money value={tx.amount} />
        </span>
      }
      onClick={() => openTx(tx)}
    />
  );
}
