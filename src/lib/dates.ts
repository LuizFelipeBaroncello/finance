// Datas "de calendário" do app (YYYY-MM-DD) sempre no fuso do usuário.
// O servidor da Vercel roda em UTC e o `toISOString()` também devolve UTC, então
// entre 21h e meia-noite (horário de Brasília) "hoje" virava "amanhã" e, no
// último dia do mês, as telas abriam no mês seguinte.
export const APP_TIME_ZONE = "America/Sao_Paulo"

const ymdFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

/** Data de calendário (YYYY-MM-DD) de um instante, no fuso do app. */
export function toAppDate(instant: Date): string {
  return ymdFormatter.format(instant)
}

/** Hoje (YYYY-MM-DD) no fuso do app. */
export function todayInAppTz(now: Date = new Date()): string {
  return toAppDate(now)
}

/** Ano e mês (1-12) de hoje no fuso do app. */
export function currentYearMonth(now: Date = new Date()): { year: number; month: number } {
  const [y, m] = todayInAppTz(now).split("-")
  return { year: Number(y), month: Number(m) }
}

/** Último dia do mês (month 1-12). */
export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * Converte a data que vem de uma API externa (ex.: Pluggy) em data de calendário.
 * - "YYYY-MM-DD" ou meia-noite UTC exata: a fonte está mandando só o dia, mantém.
 * - Qualquer outro horário: é um instante real; converte para o fuso do app
 *   (um Pix às 22h de Brasília chega como 01:00Z do dia seguinte).
 */
export function externalDateToAppDate(value: string): string {
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const instant = new Date(trimmed)
  if (Number.isNaN(instant.getTime())) return trimmed.slice(0, 10)
  const isUtcMidnight =
    instant.getUTCHours() === 0 &&
    instant.getUTCMinutes() === 0 &&
    instant.getUTCSeconds() === 0 &&
    instant.getUTCMilliseconds() === 0
  if (isUtcMidnight) return instant.toISOString().slice(0, 10)
  return toAppDate(instant)
}
