"use client";

import { useState } from "react";
import { parseDecimal } from "../_lib/money";
import { TextInput } from "./kit";

const show = (value: number) =>
  Number(value.toFixed(6)).toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false });

/** Número com unidade. `percent` guarda fração: a pessoa digita 1,7 e o valor é 0,017. */
export function NumberInput({
  value,
  onValue,
  percent = false,
  suffix = percent ? "%" : undefined,
  ...props
}: {
  value: number;
  onValue: (value: number) => void;
  percent?: boolean;
  suffix?: string;
} & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const factor = percent ? 100 : 1;
  // O texto é da pessoa enquanto digita: "1," não pode virar "1".
  const [text, setText] = useState(() => show(value * factor));
  return (
    <div className="relative">
      <TextInput
        inputMode="decimal"
        className={suffix ? "pr-20" : undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const parsed = parseDecimal(e.target.value || "0");
          if (parsed !== null && parsed >= 0) onValue(parsed / factor);
        }}
        onBlur={() => setText(show(value * factor))}
        {...props}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[14px] text-n-ink-2">
          {suffix}
        </span>
      )}
    </div>
  );
}
