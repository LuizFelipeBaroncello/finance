import { expect, test } from "vitest";
import { dateWindow, mapPluggyTransaction } from "./map";

test("dateWindow returns from = today - days and to = today, ISO date only", () => {
  const { from, to } = dateWindow(30, new Date("2026-05-11T12:00:00Z"));
  expect(to).toBe("2026-05-11");
  expect(from).toBe("2026-04-11");
});

test("dateWindow supports 20 days", () => {
  const { from, to } = dateWindow(20, new Date("2026-05-11T00:00:00Z"));
  expect(from).toBe("2026-04-21");
  expect(to).toBe("2026-05-11");
});

test("mapPluggyTransaction DEBIT -> negative rawAmount, type debit, abs amount", () => {
  const row = mapPluggyTransaction({
    description: "MERCADO X",
    amount: 50.5,
    type: "DEBIT",
    date: "2026-05-10T03:00:00.000Z",
  });
  expect(row.description).toBe("MERCADO X");
  expect(row.amount).toBe(50.5);
  expect(row.rawAmount).toBe(-50.5);
  expect(row.type).toBe("debit");
  expect(row.date).toBe("2026-05-10");
});

test("mapPluggyTransaction CREDIT -> positive rawAmount, type credit", () => {
  const row = mapPluggyTransaction({
    description: "SALARIO",
    amount: 1000,
    type: "CREDIT",
    date: "2026-05-01",
  });
  expect(row.rawAmount).toBe(1000);
  expect(row.type).toBe("credit");
  expect(row.date).toBe("2026-05-01");
});

test("mapPluggyTransaction uses abs of given amount regardless of sign", () => {
  const row = mapPluggyTransaction({
    description: "X",
    amount: -42,
    type: "DEBIT",
    date: "2026-05-02",
  });
  expect(row.amount).toBe(42);
  expect(row.rawAmount).toBe(-42);
});

test("mapPluggyTransaction: Pix às 22h de Brasília fica no dia certo", () => {
  const row = mapPluggyTransaction({
    description: "PIX",
    amount: 10,
    type: "DEBIT",
    date: "2026-12-21T01:00:00.000Z",
  });
  expect(row.date).toBe("2026-12-20");
});

test("mapPluggyTransaction cartão: compra positiva, estorno negativo", () => {
  const compra = mapPluggyTransaction(
    { description: "LOJA", amount: 30, type: "DEBIT", date: "2026-12-10" },
    true,
  );
  const estorno = mapPluggyTransaction(
    { description: "ESTORNO LOJA", amount: 30, type: "CREDIT", date: "2026-12-11" },
    true,
  );
  expect(compra.rawAmount).toBe(30);
  expect(estorno.rawAmount).toBe(-30);
});
