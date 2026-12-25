"use client";

import { createElement } from "react";
import {
  ArrowLeftRight,
  Baby,
  Banknote,
  Briefcase,
  Car,
  CircleHelp,
  Clapperboard,
  CreditCard,
  Dumbbell,
  Fuel,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  PawPrint,
  PiggyBank,
  Pill,
  Plane,
  Receipt,
  Scissors,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Tv,
  Utensils,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { normalizeText } from "@/lib/transactions/rules";
import { cn } from "@/lib/utils";

/**
 * Ordem fixa e validada para daltonismo nas vizinhanças (barras empilhadas).
 * A cor segue a macro pela posição dela no cadastro, nunca pelo ranking.
 */
export const MACRO_COLORS = [1, 2, 3, 4, 5, 6].map((i) => `var(--n-m${i})`);
export const NEUTRAL = "var(--n-neutral)";

export function macroColor(index: number | undefined) {
  return index === undefined ? NEUTRAL : (MACRO_COLORS[index] ?? NEUTRAL);
}

const ICONS: [RegExp, LucideIcon][] = [
  [/mercado|supermerc|feira|hortifruti/, ShoppingCart],
  [/restaur|aliment|ifood|lanch|comida|bar|padaria|cafe/, Utensils],
  [/combust|gasolin|posto/, Fuel],
  [/uber|taxi|transport|carro|veicul|estacion|onibus|metro/, Car],
  [/farmac|remedio|medicament/, Pill],
  [/saude|medic|dentist|plano de|terapia|exame/, HeartPulse],
  [/academia|esporte|treino|futebol/, Dumbbell],
  [/alugue|casa|morad|condom|imovel|financiam|iptu/, House],
  [/luz|energia|agua|gas\b|conta/, Zap],
  [/internet|celular|telefon/, Smartphone],
  [/assinat|stream|netflix|spotify/, Tv],
  [/lazer|cinema|show|entreten|jogo|hobby/, Clapperboard],
  [/viag|hotel|passag|ferias/, Plane],
  [/educa|curso|escola|faculd|livro/, GraduationCap],
  [/roupa|vestu|calcad/, Shirt],
  [/beleza|cabel|barbe|estetic/, Scissors],
  [/pet|cachorro|gato|veterin/, PawPrint],
  [/filh|bebe|crianca/, Baby],
  [/presente|doac/, Gift],
  [/salario|pagamento|holerite/, Banknote],
  [/freela|servico|trabalho|empresa/, Briefcase],
  [/invest|rendiment|dividend|juros|poupan|aporte|reserva/, PiggyBank],
  [/cartao|fatura/, CreditCard],
  [/imposto|taxa|tarifa|multa/, Receipt],
  [/manuten|reform|conserto/, Wrench],
  [/compra|shopping|loja|amazon/, ShoppingBag],
];

function iconFor(name: string): LucideIcon | null {
  const text = normalizeText(name);
  return ICONS.find(([re]) => re.test(text))?.[1] ?? null;
}

export function CategoryTile({
  name,
  color = NEUTRAL,
  transfer,
  className,
}: {
  name: string | null;
  color?: string;
  transfer?: boolean;
  className?: string;
}) {
  const icon = transfer ? ArrowLeftRight : name ? iconFor(name) : CircleHelp;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-2xl text-[16px] font-semibold text-n-ink",
        className,
      )}
      style={{ background: `color-mix(in srgb, ${color} 18%, var(--color-n-card))` }}
    >
      {icon ? createElement(icon, { className: "size-5", strokeWidth: 1.9 }) : name?.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{ background: color }}
    />
  );
}
