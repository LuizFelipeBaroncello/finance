const full = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** 1234.5 → "1.234,50" */
export function formatAmount(value: number) {
  return full.format(value);
}

export function brl(value: number) {
  return `${value < 0 ? "−" : ""}R$ ${full.format(Math.abs(value))}`;
}

/** Sem centavos, para tabelas densas: "R$ 1.235". */
export function brlWhole(value: number) {
  const abs = whole.format(Math.abs(value));
  return `${value < 0 && abs !== "0" ? "−" : ""}R$ ${abs}`;
}

/**
 * Para eixos e rótulos apertados: "R$ 850", "R$ 12,4 mil", "R$ 1,2 mi". Só o
 * espaço depois do "R$" quebra linha, para "mil" nunca ficar sozinho.
 */
export function compact(value: number) {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 999_500) return `${sign}R$ ${oneDecimal.format(abs / 1_000_000)}\u00a0mi`;
  if (abs >= 10_000) return `${sign}R$ ${oneDecimal.format(abs / 1_000)}\u00a0mil`;
  return brlWhole(value);
}

export function percent(ratio: number) {
  const value = ratio * 100;
  return `${Math.abs(value) < 10 ? oneDecimal.format(value) : whole.format(value)}%`;
}

/** Máscara de centavos: lê só os dígitos, como nos apps de banco. */
export function centsFromInput(text: string) {
  const digits = text.replace(/\D/g, "").slice(0, 13);
  return digits ? Number(digits) / 100 : 0;
}

/** Decimal livre ("12,5", "1.234,56" ou "12.5"); null quando não é número. */
export function parseDecimal(text: string): number | null {
  const raw = text.trim().replace(/\s/g, "");
  if (!raw) return null;
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** Teto "redondo" para o eixo de um gráfico. */
export function niceMax(value: number) {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.5, 2, 3, 4, 5, 8, 10].find((s) => s * pow >= value) ?? 10;
  return step * pow;
}

/**
 * Três marcas "redondas" que envolvem os valores, sem partir do zero. null quando
 * partir do zero já mostra bem a variação.
 */
export function niceSpan(low: number, high: number): [number, number, number] | null {
  if (low <= 0 || low < high * 0.5) return null;
  const spread = Math.max(high - low, high * 0.02);
  for (let step = niceMax(spread / 2); ; step = niceMax(step * 1.01)) {
    const base = Math.floor(low / step) * step;
    if (base + 2 * step >= high) return [base, base + step, base + 2 * step];
  }
}
