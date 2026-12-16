"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { settingsToRow, type HousingSettings } from "@/lib/housing/settings"
import type { Position } from "@/lib/housing/engine"

async function clientId() {
  const supabase = await createClient()
  const { data } = await supabase.from("client").select("client_id").maybeSingle()
  return { supabase, clientId: data?.client_id ?? null }
}

const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v)

export async function saveHousingSettings(settings: HousingSettings) {
  const { supabase, clientId: id } = await clientId()
  if (!id) return { error: "Não autorizado" }
  const row = settingsToRow(settings)
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === "number" && !finite(v)) return { error: `Valor inválido em ${k}` }
  }
  const { error } = await supabase
    .from("housing_settings")
    .upsert({ ...row, client_id: id, updated_at: new Date().toISOString() } as never, {
      onConflict: "client_id",
    })
  if (error) return { error: error.message }
  revalidatePath("/next-home")
  return { ok: true }
}

export async function saveHousingSnapshot(snapshotDate: string, p: Position, notes: string | null) {
  const { supabase, clientId: id } = await clientId()
  if (!id) return { error: "Não autorizado" }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) return { error: "Data inválida" }
  const values = [p.invested, p.liquidReserve, p.currentHomeValue, p.currentHomeDebt, p.carValue, p.fgtsBalance, p.houseFund ?? 0]
  if (!values.every((v) => finite(v) && v >= 0)) return { error: "Valores devem ser números ≥ 0" }

  const { error } = await supabase.from("housing_snapshot").upsert(
    {
      client_id: id,
      snapshot_date: snapshotDate,
      invested_total: p.invested,
      liquid_reserve: p.liquidReserve,
      current_home_value: p.currentHomeValue,
      current_home_debt: p.currentHomeDebt,
      car_value: p.carValue,
      fgts_balance: p.fgtsBalance,
      house_fund: p.houseFund ?? 0,
      notes,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "client_id,snapshot_date" }
  )
  if (error) return { error: error.message }
  revalidatePath("/next-home")
  return { ok: true }
}
