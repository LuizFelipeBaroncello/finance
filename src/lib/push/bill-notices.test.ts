import { describe, expect, it } from "vitest";
import type { BillMonth } from "@/app/new/_lib/bills";
import { isPushEndpoint, noticesFor, type OwnedBill } from "./bill-notices";

const today = "2026-06-01";
const bill = (p: Partial<OwnedBill>): OwnedBill => ({
  id: 1, clientId: 1, direction: "out", name: "Luz", amount: 120, dueDay: 1, payment: "debit", months: [], start: "2026-01", end: null, categoryId: null, matchText: "", notify: true, ...p,
});
const own = (p: Partial<BillMonth>): BillMonth => ({ billId: 1, month: "2026-06", amount: null, skipped: false, paid: false, txId: null, ...p });
const run = (bills: OwnedBill[], months: BillMonth[] = [], sent: string[] = []) =>
  noticesFor({ bills, months, sent: new Set(sent), today }).map((n) => [n.clientId, n.title, n.body]);

describe("aviso no dia da conta", () => {
  it("uma conta e uma entrada", () => {
    expect(run([bill({})])).toEqual([[1, "Luz vence hoje", "R$ 120,00"]]);
    expect(run([bill({ direction: "in", name: "Salário", amount: 5000 })])).toEqual([[1, "Salário cai hoje", "R$ 5.000,00"]]);
  });

  it("junta as da mesma pessoa e separa as de outra", () => {
    expect(run([bill({}), bill({ id: 2, name: "Internet", amount: 99.9 }), bill({ id: 3, clientId: 2, name: "Aluguel" })])).toEqual([
      [1, "2 contas para hoje", "Luz: R$ 120,00\nInternet: R$ 99,90"],
      [2, "Aluguel vence hoje", "R$ 120,00"],
    ]);
  });

  it("recupera até dois dias, também na virada do mês", () => {
    expect(run([bill({ dueDay: 30 })])).toEqual([[1, "Luz venceu em 30/05", "R$ 120,00"]]);
    expect(run([bill({ dueDay: 29 })])).toEqual([]);
  });

  it("não avisa a paga, a pulada, a já avisada, a silenciada nem a quitada", () => {
    expect(run([bill({})], [own({ paid: true })])).toEqual([]);
    expect(run([bill({})], [own({ txId: 9 })])).toEqual([]);
    expect(run([bill({})], [own({ skipped: true })])).toEqual([]);
    expect(run([bill({})], [], ["1:2026-06"])).toEqual([]);
    expect(run([bill({ notify: false })])).toEqual([]);
    expect(run([bill({ end: "2026-05" })])).toEqual([]);
  });

  it("usa o valor próprio do mês", () => {
    expect(run([bill({})], [own({ amount: 87 })])[0][2]).toBe("R$ 87,00");
  });
});

describe("endereço de push", () => {
  it("aceita só os serviços conhecidos", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(isPushEndpoint("https://push.apple.com.example.com/x")).toBe(false);
    expect(isPushEndpoint("https://localhost/x")).toBe(false);
    expect(isPushEndpoint("nada")).toBe(false);
  });
});
