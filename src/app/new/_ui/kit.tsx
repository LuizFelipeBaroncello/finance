"use client";

import { useId, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { ChevronRight, RotateCw } from "lucide-react";
import { MASK, useCurrencyVisibility } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { brl, brlWhole, centsFromInput, compact, formatAmount } from "../_lib/money";

/* ── Valores ────────────────────────────────────────────────────────────── */

/** Valor em destaque: "R$" e centavos recuam para o número se ler primeiro. */
export function BigMoney({ value, className }: { value: number; className?: string }) {
  const { hidden } = useCurrencyVisibility();
  const [int, cents] = formatAmount(Math.abs(value)).split(",");
  return (
    <span className={cn("whitespace-nowrap font-semibold tracking-[-0.035em]", className)}>
      <span className="mr-[0.2em] text-[0.5em] font-medium tracking-normal opacity-60">R$</span>
      {hidden ? (
        <span className="align-[0.08em] text-[0.62em] tracking-[0.08em]">••••</span>
      ) : (
        <>
          {value < 0 && "−"}
          {int}
          <span className="text-[0.55em] font-medium opacity-60">,{cents}</span>
        </>
      )}
    </span>
  );
}

export function Money({ value, className }: { value: number; className?: string }) {
  const { hidden } = useCurrencyVisibility();
  return <span className={cn("whitespace-nowrap", className)}>{hidden ? MASK : brl(value)}</span>;
}

/** Formatadores que respeitam o "esconder valores", para textos e gráficos. */
export function useFormat() {
  const { hidden } = useCurrencyVisibility();
  return {
    hidden,
    brl: (v: number) => (hidden ? MASK : brl(v)),
    whole: (v: number) => (hidden ? "R$ ••" : brlWhole(v)),
    compact: (v: number) => (hidden ? "••" : compact(v)),
  };
}

/* ── Superfícies ────────────────────────────────────────────────────────── */

export function Card({
  title,
  action,
  className,
  children,
  ...rest
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
} & Omit<React.ComponentProps<"section">, "title">) {
  return (
    <section className={cn("min-w-0 rounded-[26px] bg-n-card p-5", className)} {...rest}>
      {(title || action) && (
        <div className="mb-4 flex min-h-8 items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("n-skeleton rounded-[26px]", className)} />;
}

/** Mostra esqueleto, erro com "tentar de novo" ou o conteúdo. */
export function Gate({
  on,
  fallback,
  children,
}: {
  on: (Pick<UseQueryResult<unknown>, "isPending" | "error"> & {
    refetch: () => unknown;
    data?: unknown;
  })[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  // Falha ao revalidar não derruba a tela: o que já está em cache continua valendo.
  const failed = on.find((q) => q.error && q.data == null);
  if (failed?.error) {
    return (
      <ErrorCard
        message={failed.error.message}
        onRetry={() => on.forEach((q) => q.error && void q.refetch())}
      />
    );
  }
  if (on.some((q) => q.isPending)) return fallback ?? <Skeleton className="h-64" />;
  return children;
}

export function ErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card className="flex flex-col items-start gap-3">
      <p className="text-[17px] font-semibold">Não consegui carregar</p>
      <p className="text-[15px] text-n-ink-2">{message}</p>
      <Button tone="soft" onClick={onRetry}>
        <RotateCw className="size-4" /> Tentar de novo
      </Button>
    </Card>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
      <p className="text-[16px] font-semibold">{title}</p>
      {children && <p className="max-w-xs text-[14px] text-n-ink-2">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/* ── Controles ──────────────────────────────────────────────────────────── */

const TONES = {
  ink: "bg-n-solid text-n-on-solid hover:bg-n-solid-2",
  accent: "bg-n-accent text-white hover:bg-n-accent-2",
  soft: "bg-n-sunk text-n-ink hover:bg-n-line",
  danger: "bg-n-bad-soft text-n-bad hover:brightness-95",
  ghost: "text-n-ink-2 hover:bg-n-sunk",
};

export function Button({
  tone = "ink",
  size = "md",
  className,
  ...props
}: { tone?: keyof typeof TONES; size?: "sm" | "md" | "lg" } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45",
        size === "sm" && "h-9 px-3.5 text-[14px]",
        size === "md" && "h-11 px-5 text-[15px]",
        size === "lg" && "h-13 w-full px-6 text-[16px]",
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

/** Alvo de toque de 44px mesmo quando o círculo visível é menor. */
export function IconButton({
  label,
  className,
  ...props
}: { label: string } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-full bg-n-card text-n-ink transition hover:bg-n-sunk active:scale-95 disabled:opacity-35",
        className,
      )}
      {...props}
    />
  );
}

/** Exclusão em dois toques, sem abrir outra janela. */
export function ConfirmButton({
  children,
  confirm = "Toque de novo para excluir",
  onConfirm,
  ...props
}: { confirm?: string; onConfirm: () => void } & Omit<React.ComponentProps<typeof Button>, "onClick">) {
  const [armed, setArmed] = useState(false);
  return (
    <Button
      tone={armed ? "danger" : "ghost"}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      onBlur={() => setArmed(false)}
      {...props}
    >
      {armed ? confirm : children}
    </Button>
  );
}

export function Chip({
  active,
  className,
  ...props
}: { active?: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[14px] font-medium transition active:scale-[0.97]",
        active ? "bg-n-solid text-n-on-solid" : "bg-n-sunk text-n-ink hover:bg-n-line",
        className,
      )}
      {...props}
    />
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  onCard = false,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  label: string;
  className?: string;
  /** Dentro de um cartão o trilho precisa ser cinza. */
  onCard?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex rounded-full p-1", onCard ? "bg-n-sunk" : "bg-n-card", className)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            // flex-auto: a largura parte do texto, senão a opção mais longa é cortada.
            "min-h-9 min-w-0 flex-auto truncate rounded-full px-3 text-[14px] font-medium transition",
            o.value === value ? "bg-n-solid text-n-on-solid" : "text-n-ink-2 hover:text-n-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ── Campos ─────────────────────────────────────────────────────────────── */

const INPUT =
  "w-full min-w-0 rounded-2xl bg-n-sunk px-4 text-[16px] text-n-ink outline-none transition placeholder:text-n-ink-3 focus:bg-n-card focus:shadow-[inset_0_0_0_2px_var(--color-n-accent)]";
const FIELD = `h-12 ${INPUT}`;

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  className?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <label htmlFor={id} className="block text-[14px] font-medium text-n-ink-2">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-[13px] text-n-ink-2">{hint}</p>}
    </div>
  );
}

export function TextInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(FIELD, className)} autoComplete="off" {...props} />;
}

/** Texto de várias linhas; cresce com o conteúdo onde o navegador permite. */
export function TextArea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      rows={2}
      className={cn(INPUT, "field-sizing-content max-h-48 min-h-20 resize-none py-3", className)}
      {...props}
    />
  );
}

/** Digitação em centavos, como nos apps de banco: 1 → 0,01 · 1234 → 12,34. */
export function MoneyInput({
  value,
  onValue,
  className,
  ...props
}: { value: number; onValue: (value: number) => void } & Omit<
  React.ComponentProps<"input">,
  "value" | "onChange"
>) {
  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-n-ink-2">
        R$
      </span>
      <input
        inputMode="numeric"
        autoComplete="off"
        className={cn(FIELD, "pl-11")}
        placeholder="0,00"
        value={value ? formatAmount(value) : ""}
        onChange={(e) => onValue(centsFromInput(e.target.value))}
        {...props}
      />
    </div>
  );
}

/** O select nativo abre a roleta do iOS, melhor que qualquer lista própria. */
export function Select({
  options,
  placeholder,
  className,
  ...props
}: {
  options: { value: string; label: string }[];
  placeholder?: string;
} & React.ComponentProps<"select">) {
  return (
    <div className={cn("relative", className)}>
      <select className={cn(FIELD, "appearance-none truncate pr-10")} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronRight className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 rotate-90 text-n-ink-2" />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-12 w-full items-center justify-between gap-4 text-left"
    >
      <span>
        <span className="block text-[16px] font-medium">{label}</span>
        {hint && <span className="block text-[13px] text-n-ink-2">{hint}</span>}
      </span>
      <span
        className={cn(
          "relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors",
          disabled && "opacity-45",
          checked ? "bg-n-accent" : "bg-[var(--n-track)]",
        )}
      >
        <span
          className={cn(
            "absolute left-0.5 top-0.5 size-[27px] rounded-full bg-white shadow-sm transition-transform",
            checked && "translate-x-5",
          )}
        />
      </span>
    </button>
  );
}

/** Linha tocável de lista. */
export function Row({
  icon,
  title,
  detail,
  value,
  onClick,
  chevron,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  value?: React.ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  className?: string;
}) {
  const content = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium">{title}</span>
        {detail && <span className="block truncate text-[13px] text-n-ink-2">{detail}</span>}
      </span>
      {value && <span className="shrink-0 text-right text-[16px] font-medium">{value}</span>}
      {chevron && <ChevronRight className="-mr-1 size-4 shrink-0 text-n-ink-3" />}
    </>
  );
  const base = "flex min-h-[60px] w-full items-center gap-3 py-2 text-left";
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        base,
        "-mx-2.5 w-[calc(100%+1.25rem)] rounded-2xl px-2.5 transition hover:bg-n-sunk active:bg-n-sunk",
        className,
      )}
    >
      {content}
    </button>
  ) : (
    <div className={cn(base, className)}>{content}</div>
  );
}

export function Tag({
  tone = "plain",
  children,
}: {
  tone?: "plain" | "lilac" | "mint" | "sky" | "peach";
  children: React.ReactNode;
}) {
  const tones = {
    plain: "bg-n-sunk text-n-ink-2",
    lilac: "bg-n-lilac text-n-ink",
    mint: "bg-n-mint text-n-ink",
    sky: "bg-n-sky text-n-ink",
    peach: "bg-n-peach text-n-ink",
  };
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
