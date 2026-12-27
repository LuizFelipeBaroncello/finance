"use client";

import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";
import { useBillAlerts } from "../_data/queries";
import type { Cell } from "../_lib/bills";
import { CellRow, useBillSheets } from "./bill-sheets";
import { Button, Empty, Gate, IconButton, Skeleton } from "./kit";
import { go } from "./router";
import { Sheet } from "./sheet";
import { createStore } from "./store";

const store = createStore({ open: false, key: 0 });
const close = () => store.set((s) => ({ ...s, open: false }));

export const openAlerts = () => store.set((s) => ({ open: true, key: s.key + 1 }));

export const alertsText = (n: number) => `${n} ${n === 1 ? "aviso" : "avisos"} de conta`;

export function AlertCount({ value, className }: { value: number; className?: string }) {
  if (value === 0) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "grid h-5 min-w-5 place-items-center rounded-full bg-n-alert px-1 text-[12px] font-semibold leading-none text-white",
        className,
      )}
    >
      {value > 9 ? "9+" : value}
    </span>
  );
}

export function AlertsBell({ className }: { className?: string }) {
  const { due } = useBillAlerts();
  return (
    <IconButton
      label={due.length > 0 ? alertsText(due.length) : "Avisos"}
      aria-haspopup="dialog"
      onClick={openAlerts}
      className={cn("relative", className)}
    >
      <Bell className="size-5" />
      <AlertCount value={due.length} className="absolute -right-1 -top-1 ring-2 ring-n-bg" />
    </IconButton>
  );
}

/** A lista de avisos, montada uma vez só: o sino aparece em várias telas. */
export function AlertsHost() {
  const { open, key } = store.use();
  const { due, bills, today } = useBillAlerts();
  const sheets = useBillSheets(today);
  const leave = (href: string) => {
    close();
    go(href);
  };
  const list = (title: string, cells: Cell[]) =>
    cells.length > 0 && (
      <section>
        <h3 className="text-[14px] font-semibold text-n-ink-2">{title}</h3>
        <ul className="divide-y">
          {cells.map((c) => (
            <li key={`${c.bill.id}:${c.month}`}>
              <CellRow
                cell={c}
                onClick={() => {
                  close();
                  sheets.openCell(c);
                }}
              />
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <>
      {key > 0 && (
        <Sheet
          key={key}
          open={open}
          onClose={close}
          title="Avisos"
          description={due.length > 0 ? "Somem quando você paga, vincula ao extrato ou pula o mês." : undefined}
          footer={
            due.length > 0 ? (
              <Button size="lg" tone="soft" onClick={() => leave("/new/planejar")}>
                Ver o mês todo
              </Button>
            ) : undefined
          }
        >
          <Gate on={[bills]} fallback={<Skeleton className="h-40" />}>
            {due.length > 0 ? (
              <div className="space-y-4">
                {list("Hoje", due.filter((c) => c.status === "today"))}
                {list("Dos últimos dias", due.filter((c) => c.status === "late"))}
              </div>
            ) : bills.data?.bills.length === 0 ? (
              <Empty
                title="Nenhuma conta prevista"
                action={<Button onClick={() => leave("/new/planejar/ano")}>Cadastrar contas</Button>}
              >
                Cadastre as contas e entradas do ano e cada uma avisa aqui no dia.
              </Empty>
            ) : (
              <Empty title="Tudo em dia">No dia de cada conta ou entrada prevista, ela aparece aqui.</Empty>
            )}
          </Gate>
        </Sheet>
      )}
      {sheets.node}
    </>
  );
}
