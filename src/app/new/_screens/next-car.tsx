"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { todayInAppTz } from "@/lib/dates";
import {
  cashMonth,
  finance,
  financeMonth,
  maxPrices,
  ownershipMonthly,
  timeline,
  type CarPlan,
} from "@/lib/car/engine";
import { addMonths, summarizeHistory } from "@/lib/housing/history";
import { DEFAULT_SETTINGS, toHistoryOptions } from "@/lib/housing/settings";
import { LineChart } from "../_charts/line-chart";
import { saveCarPlan, useSave } from "../_data/mutations";
import {
  keys,
  useAssets,
  useCarPlan,
  useLookups,
  useTransactions,
  type CarSettings,
} from "../_data/queries";
import { percent } from "../_lib/money";
import { toHistoryTxs } from "../_lib/next-home";
import { monthName } from "../_lib/periods";
import { AssumptionsCard, type AssumptionGroup } from "../_ui/assumptions";
import { BigMoney, Card, Gate, Money, MoneyInput, Skeleton, useFormat } from "../_ui/kit";

const monthText = (ym: string) => `${monthName(Number(ym.slice(5, 7)))} de ${ym.slice(0, 4)}`;
const rate = (value: number, digits = 1) =>
  `${(value * 100).toLocaleString("pt-BR", { maximumFractionDigits: digits })}%`;

export function CarView() {
  const today = todayInAppTz();
  const plan = useCarPlan();
  const assets = useAssets();
  const lookups = useLookups();
  const txs = useTransactions({ from: `${Number(today.slice(0, 4)) - 2}-01-01`, to: today });
  const salary = useMemo(
    () =>
      summarizeHistory(toHistoryTxs(txs.txs, lookups.categories), toHistoryOptions(DEFAULT_SETTINGS, today))
        .salaryMonthlyAvg12,
    [txs.txs, lookups.categories, today],
  );
  const cars = assets.data?.vehicles.filter((v) => !v.is_sold && v.vehicle_type === "car") ?? [];
  const current = cars.reduce((s, v) => s + Number(v.current_estimated_value ?? v.purchase_price), 0);
  return (
    <Gate on={[plan, assets, txs]} fallback={<Skeleton className="h-[40rem]" />}>
      {plan.data && <Planner settings={plan.data} salary={salary} current={current} today={today} />}
    </Gate>
  );
}

function Planner({
  settings,
  salary,
  current,
  today,
}: {
  settings: CarSettings;
  salary: number;
  current: number;
  today: string;
}) {
  const fmt = useFormat();
  const { run } = useSave();
  const [price, setPrice] = useState(settings.price);
  const wanted = useDeferredValue(price);
  const plan: CarPlan = useMemo(
    () => ({
      ...settings,
      price: wanted,
      tradeIn: settings.tradeIn ?? current,
      monthlyIncome: settings.monthlyIncome ?? salary,
    }),
    [settings, wanted, current, salary],
  );
  const months = useMemo(() => timeline(plan), [plan]);
  const cash = cashMonth(months);
  const now = finance(plan, months[0]);
  const later = financeMonth(plan, months);
  const max = useMemo(() => maxPrices(plan), [plan]);
  const own = ownershipMonthly(plan);
  const at = (t: number) => (t === 0 ? "hoje" : `em ${monthText(addMonths(today.slice(0, 7), t))}`);
  const limit = plan.maxIncomePct * plan.monthlyIncome;

  function savePrice() {
    if (price === settings.price) return;
    void run((qc) => saveCarPlan(qc, { ...settings, price }), { invalidate: [keys.carPlan] });
  }

  // Um pouco além da compra à vista: mostra o cruzamento sem espremer o começo.
  const shown = months.slice(0, Math.min(months.length, Math.max(25, (cash?.t ?? 60) + 7)));
  const last = shown.length - 1;

  const groups: AssumptionGroup<CarSettings>[] = [
    {
      key: "money",
      title: "Dinheiro para o carro",
      summary: `${fmt.brl(plan.saved)} guardados, ${fmt.brl(plan.monthlySaving)} por mês`,
      fields: [
        { key: "saved", label: "Já guardado", kind: "money", half: true },
        { key: "monthlySaving", label: "Guardar por mês", kind: "money", half: true },
        {
          key: "tradeIn",
          label: "Carro atual na troca",
          kind: "money",
          auto: { value: current, from: current > 0 ? "Do seu patrimônio" : "Nenhum carro no patrimônio" },
        },
        { key: "returnAnnual", label: "O guardado rende", kind: "percent", half: true, hint: "Ao ano" },
      ],
    },
    {
      key: "loan",
      title: "Financiamento",
      summary: `${rate(plan.interestMonthly, 2)} ao mês em ${plan.termMonths} parcelas`,
      fields: [
        { key: "interestMonthly", label: "Juros ao mês", kind: "percent", half: true },
        { key: "termMonths", label: "Parcelas", kind: "number", suffix: "meses", half: true },
        { key: "maxIncomePct", label: "O carro pode tomar até", kind: "percent", hint: "Da renda, somando parcela e custos" },
        {
          key: "monthlyIncome",
          label: "Renda por mês",
          kind: "money",
          auto: { value: salary, from: "Média do salário no extrato" },
        },
      ],
    },
    {
      key: "costs",
      title: "Custos do carro",
      summary: `Seguro ${rate(plan.insurancePctAnnual)}, IPVA ${rate(plan.taxPctAnnual)} ao ano`,
      fields: [
        { key: "insurancePctAnnual", label: "Seguro", kind: "percent", half: true, hint: "Do preço, ao ano" },
        { key: "taxPctAnnual", label: "IPVA e licenciamento", kind: "percent", half: true, hint: "Do preço, ao ano" },
        { key: "runningMonthly", label: "Combustível e manutenção por mês", kind: "money" },
        { key: "purchaseCostsPct", label: "Documentação na compra", kind: "percent", half: true },
      ],
    },
    {
      key: "future",
      title: "Preço ao longo do tempo",
      summary: `Novo sobe ${rate(plan.priceGrowthAnnual)}, usado perde ${rate(plan.depreciationAnnual)} ao ano`,
      fields: [
        { key: "priceGrowthAnnual", label: "O carro novo sobe", kind: "percent", half: true, hint: "Ao ano" },
        { key: "depreciationAnnual", label: "Depois de comprado perde", kind: "percent", half: true, hint: "Ao ano" },
      ],
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-4">
      <div className="space-y-3 lg:space-y-4">
        <section className="rounded-[26px] bg-n-night p-5 text-white">
          <label htmlFor="car-price" className="text-[15px] text-white/70">
            O carro que você quer custa
          </label>
          <MoneyInput
            id="car-price"
            className="mt-2 text-n-ink"
            value={price}
            placeholder="Preço hoje"
            onValue={setPrice}
            onBlur={savePrice}
          />
          {wanted > 0 ? (
            <>
              <p className="mt-5 text-[15px] text-white/70">
                {cash ? "À vista, dá para comprar" : <>Guardando <Money value={plan.monthlySaving} /> por mês</>}
              </p>
              <p className="text-[28px] font-semibold leading-tight tracking-[-0.03em]">
                {cash ? (cash.t === 0 ? "hoje" : at(cash.t)) : "não chega em 10 anos"}
              </p>
              {cash && cash.t > 0 && (
                <p className="text-[15px] text-white/70">
                  São {cash.t} {cash.t === 1 ? "mês" : "meses"}. Até lá ele deve custar{" "}
                  <Money value={cash.cost} className="font-medium text-white" />, com a documentação
                </p>
              )}
            </>
          ) : (
            <p className="mt-4 text-[15px] text-white/70">Informe o preço para ver quando cabe e quanto pesa por mês.</p>
          )}
        </section>

        {wanted > 0 && (
          <>
            <Card title="Financiando hoje">
              {now.financed <= 0 ? (
                <p className="text-[15px] text-n-ink-2">Não precisa: você já tem o valor inteiro.</p>
              ) : (
                <>
                  <BigMoney value={now.installment} className="block text-[34px] leading-tight" />
                  <p className="text-[15px] text-n-ink-2">
                    por mês, em {plan.termMonths} parcelas, com <Money value={now.downPayment} /> de entrada
                  </p>
                  <div className={`mt-4 rounded-3xl p-4 ${now.fits ? "bg-n-mint" : "bg-n-peach"}`}>
                    <p className="text-[17px] font-semibold">
                      {now.fits
                        ? "Cabe na sua renda"
                        : now.incomeShare === null
                          ? "Informe a renda para saber se cabe"
                          : "Pesa mais do que você definiu"}
                    </p>
                    {now.incomeShare !== null && (
                      <p className="text-[15px] text-n-ink-2">
                        Com os custos, <Money value={now.monthlyCost} className="font-medium text-n-ink" /> por mês:{" "}
                        {percent(now.incomeShare)} da renda, limite de {percent(plan.maxIncomePct)}
                      </p>
                    )}
                    {!now.fits && later && (
                      <p className="text-[15px] text-n-ink-2">
                        Guardando mais, financiar passa a caber {at(later.t)}
                      </p>
                    )}
                  </div>
                  <p className="mt-4 text-[15px] text-n-ink-2">
                    Só de juros são <Money value={now.interest} className="font-medium text-n-ink" />
                    {cash && cash.t > 0 && `, o preço de não esperar ${cash.t} meses`}
                  </p>
                </>
              )}
            </Card>
            <Card title="Guardado e preço do carro">
              <LineChart
                height={220}
                summary="Dinheiro disponível e preço do carro mês a mês"
                labels={shown.map((m) => monthText(addMonths(today.slice(0, 7), m.t)))}
                ticks={[0, Math.round(last / 3), Math.round((last * 2) / 3), last].map((i) => {
                  const ym = addMonths(today.slice(0, 7), i);
                  return { at: i, label: `${monthName(Number(ym.slice(5, 7))).slice(0, 3)}/${ym.slice(2, 4)}` };
                })}
                series={[
                  { name: "Você tem", color: "var(--n-m1)", values: shown.map((m) => m.available), area: true },
                  { name: "O carro custa", color: "var(--n-m2)", values: shown.map((m) => m.cost) },
                ]}
              />
            </Card>
          </>
        )}
      </div>
      <div className="space-y-3 lg:space-y-4">
        <Card title="O que cabe hoje">
          <dl className="-my-2 divide-y text-[16px]">
            <Line label="À vista" value={max.cash} />
            <Line label="Financiando" value={max.financed} />
          </dl>
          <p className="mt-3 text-[13px] text-n-ink-2">
            Financiando, com até <Money value={limit} /> por mês entre parcela e custos
          </p>
        </Card>
        {wanted > 0 && (
          <Card title="Quanto custa ter">
            <BigMoney value={own.cash} className="block text-[30px] leading-tight" />
            <p className="text-[15px] text-n-ink-2">por mês, fora a parcela</p>
            <dl className="mt-2 divide-y text-[16px]">
              <Line label="Seguro" value={own.insurance} />
              <Line label="IPVA e licenciamento" value={own.tax} />
              <Line label="Combustível e manutenção" value={own.running} />
              <Line label="Desvalorização, que não sai do bolso" value={own.depreciation} />
            </dl>
          </Card>
        )}
        <AssumptionsCard
          title="Premissas"
          groups={groups}
          values={settings}
          save={(qc, next) => saveCarPlan(qc, { ...next, price, termMonths: Math.min(120, Math.max(1, Math.round(next.termMonths))) })}
          invalidate={[keys.carPlan]}
        />
      </div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3">
      <dt className="text-n-ink-2">{label}</dt>
      <dd className="font-medium">
        <Money value={value} />
      </dd>
    </div>
  );
}
