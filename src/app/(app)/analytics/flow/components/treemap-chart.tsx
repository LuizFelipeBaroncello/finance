"use client"

import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { MASK, useCurrencyVisibility } from "@/lib/currency"
import { squarify, type TreemapGroup } from "../lib/treemap-layout"

/** Espaço entre blocos, em px. */
const GAP = 3
const TEXT_COLOR = "#0b0b0f"

const compactBRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
})

const fullBRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
})

type Tile = {
  key: string
  name: string
  group: string
  value: number
  color: string
  x: number
  y: number
  w: number
  h: number
}

interface TreemapChartProps {
  groups: TreemapGroup[]
  /** Base para o percentual (o maior entre receitas e despesas). */
  total: number
}

/** Altura do mapa: mais alto que largo no celular, paisagem no desktop. */
function chartHeight(width: number) {
  if (width < 640) return Math.round(width * 1.35)
  return Math.round(Math.min(640, Math.max(460, width * 0.55)))
}

export function TreemapChart({ groups, total }: TreemapChartProps) {
  const { hidden } = useCurrencyVisibility()
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<{ tile: Tile; x: number; y: number } | null>(
    null
  )

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width)
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const height = width > 0 ? chartHeight(width) : 480

  const tiles = useMemo<Tile[]>(() => {
    if (width <= 0) return []
    const groupRects = squarify(groups, { x: 0, y: 0, w: width, h: height })
    return groupRects.flatMap((g) =>
      squarify(
        [...g.items].sort((a, b) => b.value - a.value),
        { x: g.x, y: g.y, w: g.w, h: g.h }
      ).map((item) => ({
        key: `${g.name}::${item.name}`,
        name: item.name,
        group: g.name,
        value: item.value,
        color: item.color,
        x: item.x,
        y: item.y,
        w: item.w,
        h: item.h,
      }))
    )
  }, [groups, width, height])

  const money = (value: number, compact = true) =>
    hidden ? MASK : (compact ? compactBRL : fullBRL).format(value)

  if (groups.length === 0) {
    return (
      <div className="flex h-[320px] items-center justify-center text-sm text-muted-foreground">
        Nenhuma despesa no período selecionado.
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      style={{ height }}
      onMouseLeave={() => setHover(null)}
    >
      {tiles.map((tile) => {
        const w = tile.w - GAP
        const h = tile.h - GAP
        if (w <= 0 || h <= 0) return null

        // A fonte do valor cresce com a área do bloco, como num pôster.
        const valueSize = Math.max(
          11,
          Math.min(40, Math.sqrt(w * h) / 6.5, w / 6.5)
        )
        const labelSize = Math.max(9, Math.min(17, valueSize * 0.45))
        const showValue = w >= 44 && h >= 22
        const showLabel = showValue && h >= valueSize + labelSize * 1.4 + 12

        return (
          <div
            key={tile.key}
            className="absolute flex flex-col justify-end overflow-hidden rounded-md p-2 leading-tight transition-[filter] hover:brightness-110"
            style={{
              left: tile.x,
              top: tile.y,
              width: w,
              height: h,
              backgroundColor: tile.color,
              color: TEXT_COLOR,
              padding: Math.min(10, Math.max(4, w / 18)),
            }}
            onMouseMove={(e) => {
              const box = containerRef.current?.getBoundingClientRect()
              if (!box) return
              setHover({ tile, x: e.clientX - box.left, y: e.clientY - box.top })
            }}
          >
            {showValue && (
              <span
                className="block truncate font-extrabold tracking-tight"
                style={{ fontSize: valueSize }}
              >
                {money(tile.value)}
              </span>
            )}
            {showLabel && (
              <span
                className="line-clamp-3 font-medium opacity-80"
                style={{ fontSize: labelSize }}
              >
                {tile.name}
              </span>
            )}
          </div>
        )
      })}

      {hover && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md"
          style={{
            left: Math.min(hover.x + 14, Math.max(0, width - 220)),
            top: Math.min(hover.y + 14, Math.max(0, height - 80)),
          }}
        >
          <p className="font-medium text-foreground">{hover.tile.name}</p>
          {hover.tile.group !== hover.tile.name && (
            <p className="text-muted-foreground">{hover.tile.group}</p>
          )}
          <p className="mt-0.5 font-medium text-foreground">
            {money(hover.tile.value, false)}
            <span className="ml-1.5 font-normal text-muted-foreground">
              ({total > 0 ? ((hover.tile.value / total) * 100).toFixed(1) : "0"}%)
            </span>
          </p>
        </div>
      )}
    </div>
  )
}
