import { describe, expect, it } from "vitest";
import { classifyExistingRowsWith } from "@/lib/transactions/classify-existing";
import { duplicateWindow, flagDuplicates, rowState } from "./review";

const row = (p: Partial<Parameters<typeof classifyExistingRowsWith>[0][number]>) => ({
  transId: 1,
  accountId: 1,
  date: "2026-12-10",
  description: "PADARIA CENTRAL",
  amount: 12,
  rawAmount: -12,
  existingType: "debit" as const,
  ...p,
});
const rules = [
  { rule_id: 1, pattern: "padaria", category_id: 5, priority: 0 },
  { rule_id: 2, pattern: "padaria central", category_id: 6, priority: 0 },
];
const accounts = [
  { account_id: 1, transfer_keywords: ["conta exemplo"] },
  { account_id: 2, transfer_keywords: ["reserva exemplo"] },
];

describe("classificação das provisórias", () => {
  it("usa a regra mais específica", () => {
    const [r] = classifyExistingRowsWith([row({})], { rules, accounts });
    expect(r).toMatchObject({ suggestedCategoryId: 6, reason: "rule", suggestedType: "debit" });
    expect(rowState(r)).toBe("ready");
  });
  it("reconhece transferência para outra conta própria, não para ela mesma", () => {
    const [out, own] = classifyExistingRowsWith(
      [row({ description: "Pix Reserva Exemplo" }), row({ description: "Pix Conta Exemplo" })],
      { rules, accounts },
    );
    expect(out.suggestedType).toBe("transfer");
    expect(own.suggestedType).toBe("debit");
    expect(rowState(own)).toBe("pending");
    expect(rowState({ ...own, noCategoryOk: true })).toBe("ready");
  });
});

describe("duplicadas", () => {
  const [r] = classifyExistingRowsWith([row({})], { rules, accounts });
  const known = { accountId: 1, date: "2026-12-11", description: "PADARIA CENTRAL ", amount: -12 };

  it("descarta a mesma transação com um dia de diferença", () => {
    const [flagged] = flagDuplicates([r], [known]);
    expect(flagged.duplicate).toBe(true);
    expect(rowState(flagged)).toBe("discard");
  });
  it("mantém quando muda conta, valor ou passa de um dia", () => {
    for (const other of [{ ...known, accountId: 2 }, { ...known, amount: 13 }, { ...known, date: "2026-12-12" }]) {
      expect(flagDuplicates([r], [other])[0].duplicate).toBeFalsy();
    }
  });
  it("busca confirmadas com folga de um dia", () => {
    expect(duplicateWindow([{ date: "2026-03-01" }, { date: "2026-02-01" }])).toEqual({ from: "2026-01-31", to: "2026-03-02" });
  });
});
