"use client";

import { useState } from "react";
import { addPluggyItem } from "@/app/(app)/accounts/pluggy-actions";
import { todayInAppTz } from "@/lib/dates";
import { WEALTH_KEYS, useSave } from "../_data/mutations";
import { keys } from "../_data/queries";
import { addDays } from "../_lib/periods";
import { Button, Field, TextInput } from "./kit";
import { Sheet } from "./sheet";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Traz para cá um banco ou corretora que a pessoa conectou no Meu Pluggy. */
export function ConnectSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run, pending } = useSave();
  const [itemId, setItemId] = useState("");
  const [from, setFrom] = useState(() => addDays(todayInAppTz(), -30));
  const problem = !UUID.test(itemId.trim()) ? "Cole o Item ID" : !from ? "Informe a data" : null;

  async function save() {
    const saved = await run(
      async () => {
        const result = await addPluggyItem(itemId.trim(), from);
        if (result.error) throw new Error(result.error);
      },
      {
        invalidate: [keys.pluggy, keys.provisional, keys.pluggyItems, keys.investmentMoves, ...WEALTH_KEYS],
        done: "Conectado. Escolha para onde vai cada conta.",
      },
    );
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Conectar banco ou corretora"
      description="Conecte no Meu Pluggy e cole aqui o Item ID. Contas, cartões e investimentos vêm juntos."
      footer={
        <Button size="lg" tone="accent" disabled={!!problem || pending} onClick={save}>
          {problem ?? (pending ? "Buscando…" : "Conectar")}
        </Button>
      }
    >
      <div className="space-y-5">
        <Field label="Item ID">
          {(id) => (
            <TextInput
              id={id}
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              autoCapitalize="none"
              spellCheck={false}
            />
          )}
        </Field>
        <Field label="Importar transações a partir de">
          {(id) => <TextInput id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}
        </Field>
      </div>
    </Sheet>
  );
}
