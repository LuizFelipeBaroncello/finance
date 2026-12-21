import { describe, expect, it } from "vitest"
import { currentYearMonth, externalDateToAppDate, lastDayOfMonth, todayInAppTz } from "./dates"

describe("todayInAppTz", () => {
  it("às 22h de Brasília (01:00Z do dia seguinte) ainda é o mesmo dia", () => {
    expect(todayInAppTz(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12-31")
  })
  it("de manhã bate com o dia UTC", () => {
    expect(todayInAppTz(new Date("2026-12-21T12:00:00Z"))).toBe("2026-12-21")
  })
})

describe("currentYearMonth", () => {
  it("no último dia do mês à noite não pula para o mês seguinte", () => {
    expect(currentYearMonth(new Date("2026-12-01T02:30:00Z"))).toEqual({ year: 2026, month: 11 })
  })
})

describe("lastDayOfMonth", () => {
  it("fevereiro e dezembro", () => {
    expect(lastDayOfMonth(2028, 2)).toBe(29)
    expect(lastDayOfMonth(2026, 12)).toBe(31)
  })
})

describe("externalDateToAppDate", () => {
  it("mantém data pura", () => {
    expect(externalDateToAppDate("2026-05-01")).toBe("2026-05-01")
  })
  it("meia-noite UTC é tratada como 'só o dia'", () => {
    expect(externalDateToAppDate("2026-05-10T00:00:00.000Z")).toBe("2026-05-10")
  })
  it("meia-noite de Brasília (03:00Z)", () => {
    expect(externalDateToAppDate("2026-05-10T03:00:00.000Z")).toBe("2026-05-10")
  })
  it("Pix às 22h de Brasília cai no dia certo", () => {
    expect(externalDateToAppDate("2026-12-21T01:00:00.000Z")).toBe("2026-12-20")
  })
})
