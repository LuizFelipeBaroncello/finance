"use client";

import { WEALTH_KEYS, saveInvestmentChoice, useSave } from "../_data/mutations";
import { useAssets, useInvestmentMoves } from "../_data/queries";
import { importedDetail, twinOf } from "../_lib/investments";
import { percent } from "../_lib/money";
import { fullDate } from "../_lib/periods";
import { ValueHistory } from "./holding-sheet";
import { BigMoney, Button, Field, Money, Row, Select, Toggle } from "./kit";
import { Sheet } from "./sheet";

const MOVE_LABEL: Record<string, string> = {
  BUY: "Aplicação",
  SELL: "Resgate",
  TAX: "Imposto",
  TRANSFER: "Transferência",
};

export function moveTitle(m: { type: string; description: string | null }) {
  return MOVE_LABEL[m.type] ?? m.description ?? "Movimento";
}

/** Uma posição importada: valor, ganho, movimentos e como ela conta no patrimônio. */
export function InvestmentSheet({ open, onClose, id }: { open: boolean; onClose: () => void; id: number }) {
  const assets = useAssets();
  const moves = useInvestmentMoves(id);
  const { run, pending } = useSave();
  const inv = assets.data?.investments.find((i) => i.investment_id === id);
  if (!inv || !assets.data) return null;

  const value = Number(inv.balance);
  const invested = inv.invested === null ? null : Number(inv.invested);
  const gain = invested === null ? null : value - invested;
  const variable = inv.asset_class === "variable";
  const replaces = inv.replaces_fixed_income_id
    ? `fixed:${inv.replaces_fixed_income_id}`
    : inv.replaces_variable_income_id
      ? `variable:${inv.replaces_variable_income_id}`
      : "";
  const twin = replaces || inv.is_hidden ? null : twinOf(inv, assets.data);

  const choose = (choice: Parameters<typeof saveInvestmentChoice>[1], done: string) =>
    void run(() => saveInvestmentChoice(id, choice), { invalidate: WEALTH_KEYS, done });
  const replace = (key: string) => {
    const [kind, item] = key.split(":");
    choose(
      {
        replaces_fixed_income_id: kind === "fixed" ? Number(item) : null,
        replaces_variable_income_id: kind === "variable" ? Number(item) : null,
      },
      key ? "O cadastro digitado parou de contar" : "O cadastro digitado voltou a contar",
    );
  };

  const options = [
    ...assets.data.fixed
      .filter((f) => !f.is_redeemed)
      .map((f) => ({ value: `fixed:${f.fixed_income_id}`, label: f.name })),
    ...assets.data.variable
      .filter((v) => !v.is_sold)
      .map((v) => ({ value: `variable:${v.variable_income_id}`, label: `${v.ticker} · ${v.name}` })),
  ];
  const rates = [
    { label: "No último mês", value: inv.last_month_rate },
    { label: "Em 12 meses", value: inv.last_year_rate },
  ].filter((r) => r.value !== null);

  return (
    <Sheet open={open} onClose={onClose} title={inv.name} description={importedDetail(inv)}>
      <div className="space-y-6">
        <div>
          <BigMoney value={value} className="block text-[36px] leading-tight" />
          {gain !== null && invested !== null ? (
            <p className="text-[15px] text-n-ink-2">
              <strong className={gain >= 0 ? "font-semibold text-n-good" : "font-semibold text-n-warn"}>
                {gain >= 0 ? "Rendeu" : "Perdeu"} <Money value={Math.abs(gain)} />
                {invested > 0 && ` (${percent(Math.abs(gain) / invested)})`}
              </strong>{" "}
              sobre <Money value={invested} /> aplicados
            </p>
          ) : (
            <p className="text-[15px] text-n-ink-2">A instituição não informou quanto foi aplicado.</p>
          )}
        </div>
        <ValueHistory kind="investment" id={id} />
        <dl className="grid grid-cols-2 gap-2">
          {rates.map((r) => (
            <Fact key={r.label} label={r.label}>
              {Number(r.value).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%
            </Fact>
          ))}
          {inv.purchase_date && <Fact label={variable ? "Comprado em" : "Aplicado em"}>{fullDate(inv.purchase_date)}</Fact>}
          {inv.due_date && <Fact label="Vence em">{fullDate(inv.due_date)}</Fact>}
          {inv.taxes !== null && Number(inv.taxes) > 0 && (
            <Fact label="Impostos já descontados">
              <Money value={Number(inv.taxes)} />
            </Fact>
          )}
          {inv.position_date && <Fact label="Posição de">{fullDate(inv.position_date)}</Fact>}
        </dl>

        {twin && (
          <div className="rounded-3xl bg-n-peach p-4">
            <p className="text-[15px]">
              Parece ser o mesmo que <strong className="font-semibold">{twin.name}</strong>, que você digitou. Os dois
              estão somando.
            </p>
            <Button
              size="sm"
              className="mt-3"
              disabled={pending}
              onClick={() => replace(`${twin.kind}:${twin.id}`)}
            >
              Contar só o importado
            </Button>
          </div>
        )}

        {options.length > 0 && !inv.is_closed && (
          <Field label="Fica no lugar de" hint="O cadastro escolhido deixa de contar, sem ser apagado">
            {(fieldId) => (
              <Select
                id={fieldId}
                value={replaces}
                placeholder="Nenhum cadastro"
                options={options}
                disabled={pending}
                onChange={(e) => replace(e.target.value)}
              />
            )}
          </Field>
        )}
        <Toggle
          label="Contar no patrimônio"
          checked={!inv.is_hidden}
          disabled={pending}
          onChange={(on) => choose({ is_hidden: !on }, on ? "Voltou a contar" : "Fora do patrimônio")}
        />

        {!!moves.data?.length && (
          <section>
            <h3 className="text-[15px] font-semibold">Movimentos</h3>
            <ul className="divide-y">
              {moves.data.map((m) => (
                <li key={m.pluggy_transaction_id}>
                  <Row
                    title={moveTitle(m)}
                    detail={fullDate(m.date)}
                    value={
                      <>
                        {m.amount > 0 && "+"}
                        <Money value={m.amount} />
                      </>
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-3xl bg-n-sunk p-4">
      <dt className="text-[13px] leading-snug text-n-ink-2">{label}</dt>
      <dd className="mt-0.5 truncate text-[16px] font-semibold">{children}</dd>
    </div>
  );
}
