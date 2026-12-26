import { describe, expect, it } from "vitest";
import { parseBillSheet } from "./bills-paste";

const sheet = [
  "projeção\tJaneiro\tFevereiro\tMarço\tAbril\tMaio\tjunho",
  "Luz\tR$ 100,00\tR$ 120,50\tR$ 130,00\tR$ 1.110,00\tR$ 90,00\tR$ 95,00",
  "Parcela carro\tR$ 1.500,00\tQuitado\tQuitado\tQuitado\tQuitado\tQuitado",
  "Lavagem Carro\tR$ 150,00\tR$ 150,00\tR$ 150,00\t---\tR$ 110,00\t---",
  "Spotfy\tR$ 20,00\tR$ 20,00\tR$ 20,00\tR$ 20,00\tR$ 20,00\tR$ 20,00",
  "IPVA\t\tR$ 600\tR$ 600\tR$ 600\t\t",
  "Seguro\t\t\t\t2.800\t\t",
  "Total por mes\t1\t1\t1\t1\t1\t1",
  "",
  "Salario 30\tR$ 5.000,00\tR$ 5.000,00\tR$ 5.000,00\tR$ 5.000,00\tR$ 5.000,00\tR$ 5.000,00",
  "Salario base Total\t1\t1\t1\t1\t1\t1",
].join("\n");
const bills = new Map(parseBillSheet(sheet, 2026).map((b) => [b.name, b]));

describe("colar do Sheets", () => {
  it("lê as contas e ignora totais e linhas vazias", () => {
    expect([...bills.keys()]).toEqual(["Luz", "Parcela carro", "Lavagem Carro", "Spotfy", "IPVA", "Seguro", "Salario 30"]);
  });

  it("valor que varia: o último é o padrão, os outros ficam no mês", () => {
    const luz = bills.get("Luz")!;
    expect(luz).toMatchObject({ amount: 95, months: [], start: "2026-01", end: null, dueDay: 10, knowsDay: false });
    expect(luz.overrides).toHaveLength(5);
    expect(luz.overrides[3]).toEqual({ month: "2026-04", amount: 1110, skipped: false });
  });

  it("quitado encerra no mês anterior e traço pula o mês", () => {
    expect(bills.get("Parcela carro")).toMatchObject({ amount: 1500, end: "2026-01", overrides: [] });
    const wash = bills.get("Lavagem Carro")!;
    expect(wash.months).toEqual([]);
    expect(wash.overrides.filter((o) => o.skipped).map((o) => o.month)).toEqual(["2026-04", "2026-06"]);
  });

  it("conta de poucos meses vira sazonal", () => {
    expect(bills.get("IPVA")).toMatchObject({ amount: 600, months: [2, 3, 4], overrides: [] });
    expect(bills.get("Seguro")).toMatchObject({ amount: 2800, months: [4] });
  });

  it("meses que a planilha ainda não preencheu não tornam a conta sazonal", () => {
    const half = "x\tjan\tfev\tmar\tabr\tmai\tjun\nLuz\t100\t100\t\t\t\t";
    expect(parseBillSheet(half, 2026)[0]).toMatchObject({ months: [], overrides: [] });
  });

  it("reconhece entrada, dia no nome e assinatura no cartão", () => {
    expect(bills.get("Salario 30")).toMatchObject({ direction: "in", dueDay: 30, knowsDay: true });
    expect(bills.get("Spotfy")!.payment).toBe("card");
    expect(bills.get("Luz")!.payment).toBe("debit");
  });

  it("sem cabeçalho de meses não lê nada", () => {
    expect(parseBillSheet("a\tb\n1\t2", 2026)).toEqual([]);
  });

  it("ano no cabeçalho vale mais que o ano aberto na tela", () => {
    const [rent] = parseBillSheet("\tdez./2026\tjan./2027\tfev./2027\nAluguel\t100\t100\t120", 2026);
    expect(rent).toMatchObject({ start: "2026-12", amount: 120, months: [] });
    expect(rent.overrides.map((o) => o.month)).toEqual(["2026-12", "2027-01"]);
  });

  it("sem ano no cabeçalho, janeiro depois de dezembro é do ano seguinte", () => {
    const [rent] = parseBillSheet("\tNovembro\tDezembro\tJaneiro\nAluguel\t100\t100\tQuitado", 2026);
    expect(rent).toMatchObject({ start: "2026-11", end: "2026-12" });
  });
});
