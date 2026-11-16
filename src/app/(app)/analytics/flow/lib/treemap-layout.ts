import { LEFTOVER_COLOR, LEFTOVER_LABEL } from "./flow-aggregations"
import type { FlowTotals } from "../types"

export type TreemapItem = {
  name: string
  value: number
  color: string
}

export type TreemapGroup = {
  name: string
  value: number
  color: string
  items: TreemapItem[]
}

export type Rect = { x: number; y: number; w: number; h: number }

export type Positioned<T> = T & Rect

/**
 * Monta os grupos do mapa de despesas a partir dos totais, respeitando as
 * categorias selecionadas. Cada macro vira um grupo; despesas sem macro e a
 * sobra do período (quando positiva) viram grupos de um item só.
 */
export function buildTreemapGroups(
  totals: FlowTotals,
  selected: Set<string>,
  showMacros: boolean
): { groups: TreemapGroup[]; total: number } {
  const groups: TreemapGroup[] = []

  for (const macro of totals.macros) {
    const items = macro.categories
      .filter((e) => selected.has(e.key))
      .map((e) => ({ name: e.name, value: e.value, color: macro.color }))
    if (items.length === 0) continue
    const value = items.reduce((s, e) => s + e.value, 0)
    groups.push({ name: macro.name, value, color: macro.color, items })
  }
  for (const e of totals.orphans) {
    if (!selected.has(e.key)) continue
    groups.push({
      name: e.name,
      value: e.value,
      color: e.color,
      items: [{ name: e.name, value: e.value, color: e.color }],
    })
  }

  const receitas = totals.income
    .filter((e) => selected.has(e.key))
    .reduce((s, e) => s + e.value, 0)
  const despesas = groups.reduce((s, g) => s + g.value, 0)
  const sobra = receitas - despesas
  if (sobra > 0) {
    groups.push({
      name: LEFTOVER_LABEL,
      value: sobra,
      color: LEFTOVER_COLOR,
      items: [{ name: LEFTOVER_LABEL, value: sobra, color: LEFTOVER_COLOR }],
    })
  }

  // Sem as macros, cada categoria vira um grupo próprio (mapa "achatado").
  const result = showMacros
    ? groups
    : groups.flatMap((g) =>
        g.items.map((item) => ({ ...item, items: [item] }))
      )

  return {
    groups: result.sort((a, b) => b.value - a.value),
    total: Math.max(receitas, despesas),
  }
}

function worstRatio(row: number[], side: number) {
  const sum = row.reduce((s, v) => s + v, 0)
  const max = Math.max(...row)
  const min = Math.min(...row)
  const s2 = side * side
  const sum2 = sum * sum
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min))
}

/**
 * Layout "squarified" (Bruls et al.): distribui os itens no retângulo
 * mantendo os blocos o mais próximo possível de quadrados. Os itens devem
 * chegar ordenados do maior para o menor.
 */
export function squarify<T extends { value: number }>(
  items: T[],
  rect: Rect
): Positioned<T>[] {
  const positive = items.filter((i) => i.value > 0)
  const total = positive.reduce((s, i) => s + i.value, 0)
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return []

  // Converte valores em áreas do retângulo disponível.
  const scale = (rect.w * rect.h) / total
  const areas = positive.map((i) => i.value * scale)
  const out: Positioned<T>[] = []

  let { x, y, w, h } = rect
  let start = 0

  while (start < positive.length) {
    const side = Math.min(w, h)
    let end = start + 1
    while (
      end < positive.length &&
      worstRatio(areas.slice(start, end + 1), side) <=
        worstRatio(areas.slice(start, end), side)
    ) {
      end++
    }

    const row = areas.slice(start, end)
    const rowSum = row.reduce((s, v) => s + v, 0)

    if (w >= h) {
      // Coluna à esquerda.
      const colW = rowSum / h
      let cy = y
      row.forEach((a, i) => {
        const ih = a / colW
        out.push({ ...positive[start + i], x, y: cy, w: colW, h: ih })
        cy += ih
      })
      x += colW
      w -= colW
    } else {
      // Linha no topo.
      const rowH = rowSum / w
      let cx = x
      row.forEach((a, i) => {
        const iw = a / rowH
        out.push({ ...positive[start + i], x: cx, y, w: iw, h: rowH })
        cx += iw
      })
      y += rowH
      h -= rowH
    }
    start = end
  }

  return out
}
