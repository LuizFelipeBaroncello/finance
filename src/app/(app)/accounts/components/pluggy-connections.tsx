"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { OptionSelect } from "@/components/ui/option-select"
import { addPluggyItem, linkPluggyAccount } from "../pluggy-actions"

const NO_ACCOUNT = "none"

export type PluggyConnection = {
  pluggy_account_id: string
  account_id: number | null
  name: string
  type: string
  number: string | null
  last_synced_at: string | null
}

interface PluggyConnectionsProps {
  connections: PluggyConnection[]
  accounts: { account_id: number; account_name: string }[]
  defaultImportFrom: string
}

export function PluggyConnections({
  connections,
  accounts,
  defaultImportFrom,
}: PluggyConnectionsProps) {
  const [itemId, setItemId] = useState("")
  const [importFrom, setImportFrom] = useState(defaultImportFrom)
  const [error, setError] = useState<string | null>(null)
  const [staged, setStaged] = useState<number | null>(null)
  const [isPending, startTransition] = useTransition()

  function run(action: () => Promise<{ staged?: number; error?: string }>, onDone?: () => void) {
    setError(null)
    setStaged(null)
    startTransition(async () => {
      const result = await action()
      if (result.error) {
        setError(result.error)
        return
      }
      setStaged(result.staged ?? null)
      onDone?.()
    })
  }

  const options = [
    { value: NO_ACCOUNT, label: "Não importar" },
    ...accounts.map((a) => ({ value: String(a.account_id), label: a.account_name })),
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle>Conexões do Pluggy</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Escolha para qual conta vai cada conexão. O que o banco enviar depois disso entra
          sozinho na revisão.
        </p>

        {connections.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {connections.map((c) => (
              <li
                key={c.pluggy_account_id}
                className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {c.name}
                    {c.number && (
                      <span className="text-muted-foreground">final {c.number.slice(-4)}</span>
                    )}
                    <Badge variant="secondary">{c.type === "CREDIT" ? "Cartão" : "Conta"}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {c.last_synced_at
                      ? `Última importação: ${new Date(c.last_synced_at).toLocaleString("pt-BR", {
                          timeZone: "America/Sao_Paulo",
                        })}`
                      : "Nada importado ainda"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <OptionSelect
                    value={c.account_id == null ? NO_ACCOUNT : String(c.account_id)}
                    onValueChange={(v) =>
                      v &&
                      run(() =>
                        linkPluggyAccount(c.pluggy_account_id, v === NO_ACCOUNT ? null : Number(v)),
                      )
                    }
                    options={options}
                    disabled={isPending}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isPending || c.account_id == null}
                    onClick={() => run(() => linkPluggyAccount(c.pluggy_account_id, c.account_id))}
                  >
                    Buscar agora
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => addPluggyItem(itemId.trim(), importFrom), () => setItemId(""))
          }}
        >
          <div className="flex-1 space-y-1">
            <label htmlFor="pluggy-item-id" className="text-sm font-medium">
              Item ID do Meu Pluggy
            </label>
            <Input
              id="pluggy-item-id"
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              required
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="pluggy-import-from" className="text-sm font-medium">
              Importar a partir de
            </label>
            <Input
              id="pluggy-import-from"
              type="date"
              value={importFrom}
              onChange={(e) => setImportFrom(e.target.value)}
              required
            />
          </div>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Buscando..." : "Adicionar"}
          </Button>
        </form>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {staged != null && staged > 0 && (
          <p className="text-sm">
            {staged} {staged === 1 ? "transação nova" : "transações novas"} para revisar.{" "}
            <Link href="/transactions/review" className="underline underline-offset-2">
              Revisar agora
            </Link>
          </p>
        )}
        {staged === 0 && <p className="text-sm text-muted-foreground">Nenhuma transação nova.</p>}
      </CardContent>
    </Card>
  )
}
