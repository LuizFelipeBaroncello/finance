"use client";

import { useState } from "react";
import { useSave } from "../_data/mutations";
import type { QueryKey } from "@tanstack/react-query";
import { Button, Card, Field, MoneyInput, Row, Select, TextInput, Toggle } from "./kit";
import { NumberInput } from "./number-input";
import { Sheet, useSheet } from "./sheet";

export type Assumption<S> = {
  key: keyof S & string;
  label: string;
  kind: "percent" | "money" | "number" | "date" | "toggle" | "select" | "categories";
  options?: { value: string; label: string }[];
  suffix?: string;
  hint?: string;
  half?: boolean;
  showIf?: (s: S) => boolean;
  /** Valor vazio (null) usa este, calculado do patrimônio ou do extrato. */
  auto?: { value: number; from: string };
};

export type AssumptionGroup<S> = {
  key: string;
  title: string;
  /** Resumo em uma linha, com os números que valem agora. */
  summary: string;
  fields: Assumption<S>[];
};

/** Premissas de um cálculo, agrupadas: cada linha abre só os campos dela. */
export function AssumptionsCard<S extends object>({
  title,
  groups,
  values,
  save,
  invalidate,
}: {
  title: string;
  groups: AssumptionGroup<S>[];
  values: S;
  save: (qc: Parameters<Parameters<ReturnType<typeof useSave>["run"]>[0]>[0], next: S) => Promise<unknown>;
  invalidate: readonly QueryKey[];
}) {
  const edit = useSheet<string>();
  const group = groups.find((g) => g.key === edit.value);
  return (
    <Card title={title}>
      <ul className="-my-2 divide-y">
        {groups.map((g) => (
          <li key={g.key}>
            <Row chevron title={g.title} detail={g.summary} onClick={() => edit.show(g.key)} />
          </li>
        ))}
      </ul>
      {group && (
        <GroupSheet
          key={edit.key}
          open={edit.open}
          onClose={edit.close}
          group={group}
          values={values}
          save={save}
          invalidate={invalidate}
        />
      )}
    </Card>
  );
}

function GroupSheet<S extends object>({
  open,
  onClose,
  group,
  values,
  save,
  invalidate,
}: {
  open: boolean;
  onClose: () => void;
  group: AssumptionGroup<S>;
} & Pick<React.ComponentProps<typeof AssumptionsCard<S>>, "values" | "save" | "invalidate">) {
  const [draft, setDraft] = useState(values);
  const { run, pending } = useSave();
  const set = (key: string, value: unknown) => setDraft((d) => ({ ...d, [key]: value }));

  async function submit() {
    const saved = await run((qc) => save(qc, draft), { invalidate, done: "Contas refeitas" });
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={group.title}
      footer={
        <Button size="lg" tone="accent" disabled={pending} onClick={() => void submit()}>
          Salvar
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-x-3 gap-y-5">
        {group.fields
          .filter((f) => !f.showIf || f.showIf(draft))
          .map((f) => (
            <AssumptionInput key={f.key} field={f} value={draft[f.key]} onChange={(v) => set(f.key, v)} />
          ))}
      </div>
    </Sheet>
  );
}

function AssumptionInput<S>({
  field: f,
  value,
  onChange,
}: {
  field: Assumption<S>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  if (f.kind === "toggle") {
    return (
      <div className="col-span-2">
        <Toggle label={f.label} checked={value === true} onChange={onChange} />
        {f.hint && <p className="mt-1 text-[13px] text-n-ink-2">{f.hint}</p>}
      </div>
    );
  }
  if (f.kind === "categories") {
    const chosen = value as number[];
    return (
      <fieldset className="col-span-2 space-y-2">
        <legend className="text-[14px] font-medium text-n-ink-2">{f.label}</legend>
        <div className="flex flex-wrap gap-2">
          {f.options!.map((o) => {
            const id = Number(o.value);
            const on = chosen.includes(id);
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? chosen.filter((c) => c !== id) : [...chosen, id])}
                className={`min-h-10 rounded-full px-4 text-[14px] font-medium transition ${
                  on ? "bg-n-solid text-n-on-solid" : "bg-n-sunk text-n-ink hover:bg-n-line"
                }`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }
  const isAuto = f.auto && value === null;
  return (
    <Field
      label={f.label}
      hint={
        f.auto ? (
          isAuto ? (
            f.auto.from
          ) : (
            <button type="button" className="font-medium text-n-accent-ink" onClick={() => onChange(null)}>
              Voltar ao automático
            </button>
          )
        ) : (
          f.hint
        )
      }
      className={f.half ? "col-span-1" : "col-span-2"}
    >
      {(id) => {
        if (f.kind === "money") {
          return <MoneyInput id={id} value={isAuto ? f.auto!.value : Number(value)} onValue={onChange} />;
        }
        if (f.kind === "select") {
          return (
            <Select id={id} value={String(value)} options={f.options!} onChange={(e) => onChange(e.target.value)} />
          );
        }
        if (f.kind === "date") {
          return (
            <TextInput
              id={id}
              type="date"
              value={String(value)}
              onChange={(e) => e.target.value && onChange(e.target.value)}
            />
          );
        }
        return (
          <NumberInput
            id={id}
            percent={f.kind === "percent"}
            suffix={f.suffix}
            value={Number(value)}
            onValue={onChange}
          />
        );
      }}
    </Field>
  );
}
