"use client";

import { useMemo, useState } from "react";
import { normalizeText } from "@/lib/transactions/rules";
import { createPastedBills, useSave } from "../_data/mutations";
import { keys } from "../_data/queries";
import type { Bill } from "../_lib/bills";
import { parseBillSheet, type PastedBill } from "../_lib/bills-paste";
import { Button, Chip, Money, Segmented, TextArea, TextInput, useFormat } from "./kit";
import { Sheet } from "./sheet";

const SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthsText = (months: number[]) => months.map((m) => SHORT[m - 1]).join(", ");

type Edit = Partial<Pick<PastedBill, "direction" | "payment">> & { day?: string; out?: boolean };

/** Traz a aba de projeção do Google Sheets: copiar lá, colar aqui e conferir. */
export function PasteBillsSheet({
  open,
  onClose,
  year,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  year: number;
  existing: Bill[];
}) {
  const fmt = useFormat();
  const { run, pending } = useSave();
  const [text, setText] = useState("");
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const parsed = useMemo(() => parseBillSheet(text, year), [text, year]);
  const names = useMemo(() => new Set(existing.map((b) => normalizeText(b.name))), [existing]);
  const fresh = parsed.filter((p) => !names.has(normalizeText(p.name)));
  const repeated = parsed.length - fresh.length;
  const edit = (name: string, patch: Edit) => setEdits((e) => ({ ...e, [name]: { ...e[name], ...patch } }));

  const ready = fresh
    .filter((p) => !edits[p.name]?.out)
    .map((p): PastedBill => {
      const e = edits[p.name];
      return {
        ...p,
        direction: e?.direction ?? p.direction,
        payment: e?.payment ?? p.payment,
        dueDay: e?.day === undefined ? p.dueDay : Number(e.day),
      };
    });
  const badDay = ready.some((p) => !(p.dueDay >= 1 && p.dueDay <= 31));

  async function create() {
    const saved = await run((qc) => createPastedBills(qc, ready), {
      invalidate: [keys.bills],
      done: `${ready.length} ${ready.length === 1 ? "conta criada" : "contas criadas"}`,
    });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Colar do Google Sheets"
      description={`Meses sem ano na planilha entram em ${year}`}
      footer={
        <Button size="lg" tone="accent" disabled={pending || ready.length === 0 || badDay} onClick={create}>
          {badDay ? "Confira os dias" : ready.length > 0 ? `Criar ${ready.length}` : "Criar contas"}
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-[15px] text-n-ink-2">
          Na planilha, selecione a tabela com a linha dos meses e a coluna com o nome das contas, copie
          e cole aqui. Traço vira mês pulado, “Quitado” encerra a conta e os totais são ignorados.
        </p>
        <TextArea
          aria-label="Tabela copiada"
          placeholder="Cole a tabela aqui"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="max-h-28 whitespace-pre text-[14px]"
        />
        {text.trim() && parsed.length === 0 && (
          <p className="text-[15px] font-medium text-n-warn">
            Não achei a linha com os meses. Inclua o cabeçalho (Janeiro, Fevereiro…) na seleção.
          </p>
        )}
        {repeated > 0 && (
          <p className="text-[14px] text-n-ink-2">
            {repeated} {repeated === 1 ? "conta já existe" : "contas já existem"} e {repeated === 1 ? "ficou" : "ficaram"} de fora.
          </p>
        )}
        {fresh.length > 0 && (
          <ul className="space-y-2">
            {fresh.map((p) => {
              const e = edits[p.name] ?? {};
              const direction = e.direction ?? p.direction;
              return (
                <li key={p.name} className="rounded-3xl bg-n-sunk p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={e.out ? "truncate text-[16px] font-medium text-n-ink-3 line-through" : "truncate text-[16px] font-medium"}>
                        {p.name}
                      </p>
                      <p className="text-[13px] text-n-ink-2">
                        <Money value={p.amount} /> · {p.months.length ? monthsText(p.months) : "todo mês"}
                        {p.end && ` · até ${SHORT[Number(p.end.slice(5)) - 1]}`}
                        {p.overrides.length > 0 &&
                          ` · ${p.overrides.length} ${p.overrides.length === 1 ? "mês diferente" : "meses diferentes"}`}
                      </p>
                    </div>
                    <Chip className="h-8 bg-n-card px-3 text-[13px]" onClick={() => edit(p.name, { out: !e.out })}>
                      {e.out ? "Incluir" : "Tirar"}
                    </Chip>
                  </div>
                  {!e.out && (
                    <div className="mt-3 flex items-center gap-2">
                      <Segmented
                        label={`Tipo de ${p.name}`}
                        className="min-w-0 flex-1"
                        value={direction === "in" ? "in" : (e.payment ?? p.payment)}
                        onChange={(v) =>
                          edit(p.name, v === "in" ? { direction: "in" } : { direction: "out", payment: v })
                        }
                        options={[
                          { value: "debit", label: "Débito" },
                          { value: "card", label: "Cartão" },
                          { value: "in", label: "Entrada" },
                        ]}
                      />
                      <div className="flex w-[5.5rem] shrink-0 items-center gap-1.5 text-[14px] text-n-ink-2">
                        dia
                        <TextInput
                          aria-label={`Dia de ${p.name}`}
                          inputMode="numeric"
                          className="h-11 bg-n-card px-2 text-center"
                          value={e.day ?? String(p.dueDay)}
                          onChange={(ev) => edit(p.name, { day: ev.target.value.replace(/\D/g, "").slice(0, 2) })}
                        />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {fresh.some((p) => !p.knowsDay) && (
          <p className="text-[13px] text-n-ink-2">
            A planilha não diz o dia do vencimento, então sugeri dia 10. Ajuste para o aviso chegar no dia certo.
          </p>
        )}
        {fmt.hidden && <p className="text-[13px] text-n-ink-2">Os valores estão escondidos.</p>}
      </div>
    </Sheet>
  );
}
