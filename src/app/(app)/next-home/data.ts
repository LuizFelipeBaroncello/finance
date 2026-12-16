import { createClient } from "@/lib/supabase/server"
import type { HistoryTx } from "@/lib/housing/history"
import { settingsFromRow, type HousingSettings } from "@/lib/housing/settings"
import type { Position } from "@/lib/housing/engine"

export interface SnapshotData extends Position {
  snapshotDate: string
  notes: string | null
}

export interface SuggestedPosition {
  position: Position
  provenance: Record<keyof Position, string>
}

export interface NextHomeData {
  today: string
  settings: HousingSettings
  hasSavedSettings: boolean
  snapshot: SnapshotData | null
  snapshots: SnapshotData[]
  suggested: SuggestedPosition
  transactions: HistoryTx[]
  categories: { category_id: number; category_name: string }[]
}

const PAGE = 1000
const isFgts = (name: string) => /fgts/i.test(name)

type RawTx = {
  trans_id: number
  date: string
  description: string
  amount: number
  type: string
  re_category_transaction: { category_id: number }[] | null
}

export async function loadNextHomeData(): Promise<NextHomeData> {
  const supabase = await createClient()
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })

  const [settingsRes, snapshotsRes, fiRes, viRes, reRes, vhRes, liabRes, catRes] = await Promise.all([
    supabase.from("housing_settings").select("*").maybeSingle(),
    supabase.from("housing_snapshot").select("*").order("snapshot_date", { ascending: false }).limit(24),
    supabase.from("fixed_income").select("name, invested_amount, is_redeemed"),
    supabase.from("variable_income").select("name, total_invested, is_sold"),
    supabase.from("real_estate").select("real_estate_id, name, current_estimated_value, purchase_price, is_sold"),
    supabase.from("vehicle").select("name, current_estimated_value, purchase_price, is_sold"),
    supabase.from("liability").select("name, outstanding_balance, real_estate_id, is_paid_off"),
    supabase.from("category").select("category_id, category_name").order("category_name"),
  ])

  // Todas as transações até hoje, paginadas (o PostgREST corta em 1000 linhas).
  const transactions: HistoryTx[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("transaction")
      .select("trans_id, date, description, amount, type, re_category_transaction(category_id)")
      .lte("date", today)
      .order("trans_id")
      .range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as unknown as RawTx[]
    for (const t of rows) {
      transactions.push({
        trans_id: t.trans_id,
        date: String(t.date).slice(0, 10),
        description: t.description,
        amount: Number(t.amount),
        type: t.type,
        category_id: t.re_category_transaction?.[0]?.category_id ?? null,
      })
    }
    if (rows.length < PAGE) break
  }

  const fi = (fiRes.data ?? []).filter((f) => !f.is_redeemed)
  const vi = (viRes.data ?? []).filter((v) => !v.is_sold)
  const homes = (reRes.data ?? []).filter((r) => !r.is_sold)
  const cars = (vhRes.data ?? []).filter((v) => !v.is_sold)
  const homeIds = new Set(homes.map((h) => h.real_estate_id))
  const debts = (liabRes.data ?? []).filter(
    (l) => !l.is_paid_off && l.real_estate_id != null && homeIds.has(l.real_estate_id)
  )

  const sum = (xs: number[]) => xs.reduce((s, v) => s + v, 0)
  const fiNonFgts = fi.filter((f) => !isFgts(f.name))
  const fgts = fi.filter((f) => isFgts(f.name))

  const suggested: SuggestedPosition = {
    position: {
      invested:
        sum(fiNonFgts.map((f) => Number(f.invested_amount))) + sum(vi.map((v) => Number(v.total_invested))),
      liquidReserve: sum(fiNonFgts.map((f) => Number(f.invested_amount))),
      currentHomeValue: sum(homes.map((h) => Number(h.current_estimated_value ?? h.purchase_price))),
      currentHomeDebt: sum(debts.map((d) => Number(d.outstanding_balance))),
      carValue: sum(cars.map((c) => Number(c.current_estimated_value ?? c.purchase_price))),
      fgtsBalance: sum(fgts.map((f) => Number(f.invested_amount))),
      houseFund: 0,
    },
    provenance: {
      invested: `fixed_income (não resgatados, exceto FGTS: ${fiNonFgts.map((f) => f.name).join(", ") || "—"}) + variable_income (não vendidos: ${vi.map((v) => v.name).join(", ") || "—"}); valor investido, não marcado a mercado`,
      liquidReserve: `Estimativa: fixed_income não resgatados exceto FGTS (${fiNonFgts.map((f) => f.name).join(", ") || "—"})`,
      currentHomeValue: `real_estate não vendidos (${homes.map((h) => h.name).join(", ") || "—"}): current_estimated_value`,
      currentHomeDebt: `liability não quitadas ligadas a esses imóveis (${debts.map((d) => d.name).join(", ") || "—"}): outstanding_balance`,
      carValue: `vehicle não vendidos (${cars.map((c) => c.name).join(", ") || "—"}): current_estimated_value`,
      fgtsBalance: `fixed_income com nome “FGTS”: invested_amount`,
      houseFund: `Não existe no banco: informe no snapshot (padrão 0)`,
    },
  }

  const snapshots: SnapshotData[] = (snapshotsRes.data ?? []).map((r) => ({
    snapshotDate: r.snapshot_date,
    invested: Number(r.invested_total),
    liquidReserve: Number(r.liquid_reserve),
    currentHomeValue: Number(r.current_home_value),
    currentHomeDebt: Number(r.current_home_debt),
    carValue: Number(r.car_value),
    fgtsBalance: Number(r.fgts_balance),
    houseFund: Number(r.house_fund ?? 0),
    notes: r.notes,
  }))

  return {
    today,
    settings: settingsFromRow(settingsRes.data as Record<string, unknown> | null),
    hasSavedSettings: !!settingsRes.data,
    snapshot: snapshots[0] ?? null,
    snapshots,
    suggested,
    transactions,
    categories: catRes.data ?? [],
  }
}
