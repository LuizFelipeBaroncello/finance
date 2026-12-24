"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { normalizeText } from "@/lib/transactions/rules";
import type { ProvisionalRow } from "@/lib/transactions/types";
import { confirmReview } from "../_data/mutations";
import { fetchProvisional, keys, useLookups } from "../_data/queries";
import { rowState } from "../_lib/review";
import { Button, Card, Empty, Gate, Skeleton } from "../_ui/kit";
import { PageHeader } from "../_ui/page";
import { ReviewBar, ReviewItem, type ReviewRow } from "../_ui/review-list";
import { go } from "../_ui/router";
import { toast } from "../_ui/toast";

type Row = ProvisionalRow & ReviewRow;

export default function ReviewScreen() {
  const qc = useQueryClient();
  const lookups = useLookups();
  const rows = useQuery({
    queryKey: keys.provisionalRows,
    queryFn: () => fetchProvisional(qc),
    // Uma revalidação no meio da revisão reordenaria a lista sob o dedo.
    refetchOnWindowFocus: false,
  });
  /** Edições por transação; a sugestão original continua no cache. */
  const [edits, setEdits] = useState<Record<number, Partial<ReviewRow>>>({});
  const [failed, setFailed] = useState<Map<number, string>>(new Map());
  const [busy, setBusy] = useState(false);

  const list = useMemo<Row[]>(
    () => (rows.data ?? []).map((r) => ({ ...r, ...edits[r.transId] })),
    [rows.data, edits],
  );
  // A ordem vem da sugestão inicial, para o cartão não pular ao ser classificado.
  const pendingFirst = useMemo(() => {
    const order = { pending: 0, ready: 1, discard: 2 };
    const initial = new Map((rows.data ?? []).map((r) => [r.transId, order[rowState(r)]]));
    return [...list].sort((a, b) => initial.get(a.transId)! - initial.get(b.transId)!);
  }, [list, rows.data]);

  const ready = list.filter((r) => rowState(r) === "ready");
  const discard = list.filter((r) => rowState(r) === "discard");
  const pending = list.length - ready.length - discard.length;

  const edit = (id: number, patch: Partial<ReviewRow>) =>
    setEdits((all) => ({ ...all, [id]: { ...all[id], ...patch } }));

  function applyRule(pattern: string, categoryId: number) {
    const text = normalizeText(pattern);
    const kind = lookups.category.get(categoryId)?.type;
    for (const r of list) {
      if (r.suggestedCategoryId === null && r.suggestedType === kind && normalizeText(r.description).includes(text)) {
        edit(r.transId, { suggestedCategoryId: categoryId, reason: "rule" });
      }
    }
  }

  async function confirm() {
    setBusy(true);
    const result = await confirmReview([...ready, ...discard]);
    setFailed(result.failed);
    setBusy(false);
    const done = [
      result.confirmed && `${result.confirmed} ${result.confirmed === 1 ? "confirmada" : "confirmadas"}`,
      result.discarded && `${result.discarded} ${result.discarded === 1 ? "descartada" : "descartadas"}`,
    ].filter(Boolean);
    if (result.failed.size > 0) toast(`${result.failed.size} não foram salvas. Veja o motivo em cada uma.`, "error");
    else toast(done.join(", "));
    void qc.invalidateQueries({ queryKey: keys.tx });
    await qc.invalidateQueries({ queryKey: keys.provisional });
  }

  return (
    <>
      <PageHeader title="Revisar" sub="Ainda fora das contas" back="/new/extrato" />
      <div className="mx-auto max-w-3xl pb-28">
        <Gate on={[rows, ...lookups.queries]} fallback={<Skeleton className="h-96" />}>
          {list.length === 0 ? (
            <Card>
              <Empty
                title="Tudo revisado"
                action={
                  <Button tone="soft" onClick={() => go("/new/extrato")}>
                    Ver extrato
                  </Button>
                }
              >
                Quando o banco enviar novas transações, elas aparecem aqui.
              </Empty>
            </Card>
          ) : (
            <Card className="divide-y py-1.5">
              {pendingFirst.map((r) => (
                <ReviewItem
                  key={r.transId}
                  row={r}
                  account={lookups.account.get(r.accountId)?.name}
                  lookups={lookups}
                  onChange={(patch) => edit(r.transId, patch)}
                  onRule={applyRule}
                  error={failed.get(r.transId)}
                />
              ))}
            </Card>
          )}
        </Gate>
      </div>
      {list.length > 0 && (
        <ReviewBar
          verb="Confirmar"
          pendingFate="para depois"
          ready={ready.length}
          discard={discard.length}
          pendingCount={pending}
          busy={busy}
          onConfirm={confirm}
        />
      )}
    </>
  );
}
