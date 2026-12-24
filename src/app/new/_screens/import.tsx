"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp, Landmark } from "lucide-react";
import {
  classifyCsvAction,
  classifyPdfAction,
  insertTransactionsBatch,
} from "@/app/(app)/transactions/import/actions";
import { currentYearMonth } from "@/lib/dates";
import { BANK_SOURCE_LABELS } from "@/lib/transactions/parsers";
import { normalizeText } from "@/lib/transactions/rules";
import type { BankSource } from "@/lib/transactions/types";
import { keys, useLookups } from "../_data/queries";
import { rowState } from "../_lib/review";
import { Button, Card, Field, Gate, Select, TextInput } from "../_ui/kit";
import { PageHeader } from "../_ui/page";
import { ReviewBar, ReviewItem, type ReviewRow } from "../_ui/review-list";
import { go } from "../_ui/router";
import { toast } from "../_ui/toast";

const PluggyConnect = dynamic(
  () => import("react-pluggy-connect").then((m) => m.PluggyConnect),
  { ssr: false },
);

type Row = ReviewRow & { id: number };

const message = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado.");

export default function ImportScreen() {
  const lookups = useLookups();
  const [batch, setBatch] = useState<{ accountId: number; rows: Row[] } | null>(null);

  if (batch) return <BatchReview batch={batch} setBatch={setBatch} />;

  return (
    <>
      <PageHeader title="Importar" back="/new/extrato" />
      <Gate on={lookups.queries}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
          <BankCard />
          <FileCard onRows={(accountId, rows) => setBatch({ accountId, rows })} />
        </div>
      </Gate>
    </>
  );
}

/* ── Open Finance ───────────────────────────────────────────────────────── */

const DAYS = [1, 2, 3, 5, 8, 13, 21, 30];

function BankCard() {
  const qc = useQueryClient();
  const { accounts } = useLookups();
  const [accountId, setAccountId] = useState("");
  const [days, setDays] = useState("30");
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function start() {
    setBusy("Abrindo o Pluggy…");
    try {
      const res = await fetch("/api/pluggy/connect-token", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "O Pluggy não respondeu.");
      setToken(json.accessToken);
    } catch (e) {
      toast(message(e), "error");
      setBusy(null);
    }
  }

  async function sync(itemId: string) {
    setToken(null);
    setBusy("Buscando transações…");
    try {
      const res = await fetch("/api/pluggy/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, accountId: Number(accountId), days: Number(days) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Falha ao sincronizar.");
      await qc.invalidateQueries({ queryKey: keys.provisional });
      void qc.invalidateQueries({ queryKey: keys.pluggy });
      if (json.inserted > 0) go("/new/revisar");
      else toast("Nenhuma transação nova no período");
    } catch (e) {
      toast(message(e), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card
      title={
        <span className="flex items-center gap-2.5">
          <Landmark className="size-5" /> Direto do banco
        </span>
      }
    >
      <p className="mb-5 text-[15px] text-n-ink-2">
        Conecta pelo Open Finance. As transações ficam em revisão até você confirmar.
      </p>
      <div className="space-y-4">
        <Field label="Conta de destino">
          {(id) => (
            <Select
              id={id}
              placeholder="Escolha a conta"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              options={accounts.map((a) => ({ value: String(a.id), label: a.name }))}
            />
          )}
        </Field>
        <Field label="Buscar">
          {(id) => (
            <Select
              id={id}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              options={DAYS.map((d) => ({
                value: String(d),
                label: d === 1 ? "Último dia" : `Últimos ${d} dias`,
              }))}
            />
          )}
        </Field>
        <Button size="lg" disabled={!accountId || busy !== null} onClick={start}>
          {busy ?? "Conectar banco"}
        </Button>
      </div>
      {token && (
        <PluggyConnect
          connectToken={token}
          onSuccess={({ item }: { item: { id: string } }) => void sync(item.id)}
          onError={(e: { message?: string }) => {
            setToken(null);
            setBusy(null);
            toast(e.message ?? "O Pluggy encerrou com erro.", "error");
          }}
          onClose={() => {
            setToken(null);
            setBusy((b) => (b === "Abrindo o Pluggy…" ? null : b));
          }}
        />
      )}
    </Card>
  );
}

/* ── Arquivo ────────────────────────────────────────────────────────────── */

const SOURCES: BankSource[] = ["nubank_debit", "nubank_credit", "bradesco_credit"];

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function FileCard({ onRows }: { onRows: (accountId: number, rows: Row[]) => void }) {
  const { accounts } = useLookups();
  const [source, setSource] = useState<BankSource>("nubank_debit");
  const [accountId, setAccountId] = useState("");
  const [year, setYear] = useState(String(currentYearMonth().year));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const isPdf = !!file && (file.type === "application/pdf" || /\.pdf$/i.test(file.name));
  const wrongPdf = isPdf && source !== "bradesco_credit";

  async function read() {
    if (!file) return;
    setBusy(true);
    try {
      const account = Number(accountId);
      const result = isPdf
        ? await classifyPdfAction(account, toBase64(await file.arrayBuffer()), Number(year))
        : await classifyCsvAction(source, account, await file.text());
      if (result.error || !result.rows) throw new Error(result.error ?? "Arquivo não reconhecido.");
      if (result.rows.length === 0) throw new Error("O arquivo não tem transações.");
      onRows(account, result.rows.map((r, id) => ({ ...r, id })));
      window.scrollTo(0, 0);
    } catch (e) {
      toast(message(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title={
        <span className="flex items-center gap-2.5">
          <FileUp className="size-5" /> De um arquivo
        </span>
      }
    >
      <p className="mb-5 text-[15px] text-n-ink-2">
        CSV do Nubank ou Bradesco, ou o PDF da fatura do Bradesco.
      </p>
      <div className="space-y-4">
        <input
          ref={input}
          type="file"
          accept=".csv,.pdf,text/csv,application/pdf"
          className="sr-only"
          aria-label="Arquivo do extrato"
          tabIndex={-1}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex min-h-24 w-full flex-col items-center justify-center gap-1 rounded-3xl border-2 border-dashed !border-n-ink-3/50 px-4 text-center transition hover:bg-n-sunk"
        >
          <span className="max-w-full truncate text-[16px] font-semibold">
            {file?.name ?? "Escolher arquivo"}
          </span>
          <span className="text-[14px] text-n-ink-2">{file ? "Tocar para trocar" : "CSV ou PDF"}</span>
        </button>
        <Field label="Origem">
          {(id) => (
            <Select
              id={id}
              value={source}
              onChange={(e) => setSource(e.target.value as BankSource)}
              options={SOURCES.map((s) => ({ value: s, label: BANK_SOURCE_LABELS[s] }))}
            />
          )}
        </Field>
        <Field label="Conta de destino">
          {(id) => (
            <Select
              id={id}
              placeholder="Escolha a conta"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              options={accounts.map((a) => ({ value: String(a.id), label: a.name }))}
            />
          )}
        </Field>
        {isPdf && !wrongPdf && (
          <Field label="Ano da fatura">
            {(id) => (
              <TextInput
                id={id}
                inputMode="numeric"
                value={year}
                onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
              />
            )}
          </Field>
        )}
        <Button
          size="lg"
          disabled={busy || !file || !accountId || wrongPdf || year.length !== 4}
          onClick={read}
        >
          {busy ? "Lendo arquivo…" : wrongPdf ? "PDF só do cartão Bradesco" : "Ler arquivo"}
        </Button>
      </div>
    </Card>
  );
}

function BatchReview({
  batch,
  setBatch,
}: {
  batch: { accountId: number; rows: Row[] };
  setBatch: (b: { accountId: number; rows: Row[] } | null) => void;
}) {
  const qc = useQueryClient();
  const lookups = useLookups();
  const [busy, setBusy] = useState(false);
  const { rows, accountId } = batch;

  const ready = rows.filter((r) => rowState(r) === "ready");
  const pending = rows.filter((r) => rowState(r) === "pending");
  const setRows = (next: Row[]) => setBatch({ accountId, rows: next });

  function applyRule(pattern: string, categoryId: number) {
    const text = normalizeText(pattern);
    const kind = lookups.category.get(categoryId)?.type;
    setRows(
      rows.map((r) =>
        r.suggestedCategoryId === null &&
        r.suggestedType === kind &&
        normalizeText(r.description).includes(text)
          ? { ...r, suggestedCategoryId: categoryId, reason: "rule" as const }
          : r,
      ),
    );
  }

  async function confirm() {
    setBusy(true);
    try {
      const result = await insertTransactionsBatch(
        accountId,
        ready.map((r) => ({
          date: r.date,
          description: r.description,
          amount: r.amount,
          type: r.suggestedType,
          categoryId: r.suggestedType === "transfer" ? null : r.suggestedCategoryId,
        })),
      );
      void qc.invalidateQueries({ queryKey: keys.tx });
      if (result.errors.length > 0) {
        // Mantém a lista: ao repetir, o que já entrou é pulado como duplicado.
        toast(
          `${result.inserted} importadas. Falhou: ${result.errors[0]}. Toque em importar de novo.`,
          "error",
        );
        return;
      }
      toast(
        `${result.inserted} importadas${result.skipped ? `, ${result.skipped} já existiam` : ""}`,
      );
      if (pending.length > 0) setRows(pending);
      else {
        setBatch(null);
        go("/new/extrato");
      }
    } catch (e) {
      toast(message(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const duplicates = rows.filter((r) => r.duplicate).length;
  return (
    <>
      <PageHeader
        title="Conferir"
        sub={`${rows.length} linhas${duplicates ? `, ${duplicates} já existem` : ""} · ${lookups.account.get(accountId)?.name ?? ""}`}
        actions={
          <Button tone="ghost" size="sm" onClick={() => setBatch(null)}>
            Cancelar
          </Button>
        }
      />
      <div className="mx-auto max-w-3xl pb-28">
        <Card className="divide-y py-1.5">
          {rows.map((r) => (
            <ReviewItem
              key={r.id}
              row={r}
              lookups={lookups}
              onChange={(patch) => setRows(rows.map((x) => (x.id === r.id ? { ...x, ...patch } : x)))}
              onRule={applyRule}
            />
          ))}
        </Card>
      </div>
      <ReviewBar
        verb="Importar"
        pendingFate="nesta lista"
        ready={ready.length}
        discard={0}
        pendingCount={pending.length}
        busy={busy}
        onConfirm={confirm}
      />
    </>
  );
}
