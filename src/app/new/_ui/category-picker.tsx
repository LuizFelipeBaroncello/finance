"use client";

import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { normalizeText } from "@/lib/transactions/rules";
import { cn } from "@/lib/utils";
import { useLookups } from "../_data/queries";
import type { Category, Kind } from "../_lib/types";
import { CategoryTile, macroColor } from "./category";
import { Button, Empty, TextInput, Toggle } from "./kit";
import { Sheet } from "./sheet";

/**
 * Escolha de categoria com busca. Um toque escolhe e fecha; "mais de uma"
 * mantém aberto para somar categorias à mesma transação.
 */
export function CategoryPicker({
  open,
  onClose,
  kind,
  selected,
  onChange,
  allowMany = false,
}: {
  open: boolean;
  onClose: () => void;
  /** undefined = todos os tipos (filtros). */
  kind?: Kind;
  selected: number[];
  onChange: (ids: number[]) => void;
  allowMany?: boolean;
}) {
  const lookups = useLookups();
  const [search, setSearch] = useState("");
  const [many, setMany] = useState(selected.length > 1);
  const multiple = allowMany && many;

  const groups = useMemo(() => {
    const text = normalizeText(search);
    const list = lookups.categories.filter(
      (c) => (!kind || c.type === kind) && (!text || normalizeText(c.name).includes(text)),
    );
    const byMacro = (id: number | null) => list.filter((c) => c.macroId === id);
    return [
      ...lookups.macros.map((m, i) => ({ name: m.name, color: macroColor(i), items: byMacro(m.id) })),
      { name: "Sem macro", color: macroColor(undefined), items: byMacro(null) },
    ].filter((g) => g.items.length > 0);
  }, [lookups, kind, search]);

  function pick(c: Category) {
    if (!multiple) {
      onChange([c.id]);
      onClose();
      return;
    }
    onChange(selected.includes(c.id) ? selected.filter((id) => id !== c.id) : [...selected, c.id]);
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Categoria"
      bodyClassName="min-h-[55dvh]"
      footer={
        multiple ? (
          <Button size="lg" onClick={onClose}>
            Usar {selected.length || "nenhuma"} {selected.length === 1 ? "categoria" : selected.length ? "categorias" : ""}
          </Button>
        ) : undefined
      }
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-n-ink-2" />
        <TextInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar categoria"
          aria-label="Buscar categoria"
          className="pl-11"
        />
      </div>
      {allowMany && (
        <div className="mt-1">
          <Toggle checked={many} onChange={setMany} label="Usar mais de uma" />
        </div>
      )}
      {groups.length === 0 && <Empty title="Nenhuma categoria encontrada" />}
      {groups.map((g) => (
        <div key={g.name} className="mt-4">
          <p className="mb-1 text-[13px] font-medium text-n-ink-2">{g.name}</p>
          {g.items.map((c) => {
            const on = selected.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => pick(c)}
                className={cn(
                  "-mx-2 flex min-h-[52px] w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 text-left text-[16px] font-medium transition hover:bg-n-sunk",
                  on && "bg-n-accent-soft hover:bg-n-accent-soft",
                )}
              >
                <CategoryTile name={c.name} color={g.color} className="size-10" />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                {on && <Check className="mr-1 size-5 text-n-accent-ink" strokeWidth={2.5} />}
              </button>
            );
          })}
        </div>
      ))}
    </Sheet>
  );
}
