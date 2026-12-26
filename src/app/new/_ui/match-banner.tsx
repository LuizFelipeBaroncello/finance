"use client";

import { useMemo } from "react";
import { ArrowRight, Link2 } from "lucide-react";
import { linkMatches, useSave } from "../_data/mutations";
import { keys } from "../_data/queries";
import { autoMatches, type Cell } from "../_lib/bills";
import { dayMonth, periodShort } from "../_lib/periods";
import type { Tx } from "../_lib/types";
import { monthOf } from "./bill-sheets";
import { Button, Money, Row } from "./kit";
import { Sheet, useSheet } from "./sheet";

/** Pagamentos do extrato que batem com contas em aberto, para vincular de uma vez. */
export function MatchBanner({
  cells,
  txs,
  linked,
  today,
}: {
  cells: Cell[];
  txs: Tx[];
  linked: Set<number>;
  today: string;
}) {
  const sheet = useSheet();
  const { run, pending } = useSave();
  const matches = useMemo(() => autoMatches(cells, txs, linked, today), [cells, txs, linked, today]);
  if (matches.length === 0 && !sheet.open) return null;
  const one = matches.length === 1;

  async function linkAll() {
    const saved = await run(() => linkMatches(matches), {
      invalidate: [keys.bills],
      done: one ? "Conta vinculada" : `${matches.length} contas vinculadas`,
    });
    if (saved) sheet.close();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => sheet.show(true)}
        className="flex w-full items-center gap-3 rounded-[26px] bg-n-lilac p-4 text-left transition active:scale-[0.99]"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-n-card/70">
          <Link2 className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">
            {matches.length} {one ? "conta apareceu" : "contas apareceram"} no extrato
          </span>
          <span className="block text-[14px] text-n-ink-2">Confira e vincule {one ? "o pagamento" : "os pagamentos"}</span>
        </span>
        <ArrowRight className="size-5 shrink-0" />
      </button>
      <Sheet
        open={sheet.open}
        onClose={sheet.close}
        title="Encontrei no extrato"
        description="Para trocar algum, abra a conta e escolha outro lançamento."
        footer={
          <Button size="lg" tone="accent" disabled={pending || matches.length === 0} onClick={linkAll}>
            {one ? "Vincular" : `Vincular ${matches.length}`}
          </Button>
        }
      >
        <ul className="divide-y">
          {matches.map((m) => (
            <li key={m.tx.id}>
              <Row
                title={`${m.cell.bill.name} · ${periodShort(monthOf(m.cell.month))}`}
                detail={`${dayMonth(m.tx.date)} · ${m.tx.description}`}
                value={
                  <>
                    <Money value={m.tx.amount} />
                    {Math.abs(m.tx.amount - m.cell.expected) >= 0.01 && (
                      <span className="block text-[13px] font-normal text-n-ink-2">
                        previsto <Money value={m.cell.expected} />
                      </span>
                    )}
                  </>
                }
              />
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
