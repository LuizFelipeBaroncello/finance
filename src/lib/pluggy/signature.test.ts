import { createHmac } from "node:crypto"
import { describe, expect, it } from "vitest"
import { verifyPluggySignature } from "./signature"

const SECRET = "whsec_teste"
const NOW = 1_795_000_000
const BODY = Buffer.from('{"event":"transactions/created","descrição":"café"}')

function sign(body: Buffer, t: number, secret = SECRET) {
  const v1 = createHmac("sha256", secret).update(`${t}.`).update(body).digest("hex")
  return `t=${t},v1=${v1}`
}

describe("verifyPluggySignature", () => {
  it("aceita a assinatura do corpo bruto", () => {
    expect(verifyPluggySignature(BODY, sign(BODY, NOW), SECRET, NOW)).toBe(true)
  })

  it("recusa corpo alterado, outro segredo e header ausente ou malformado", () => {
    expect(verifyPluggySignature(Buffer.from("{}"), sign(BODY, NOW), SECRET, NOW)).toBe(false)
    expect(verifyPluggySignature(BODY, sign(BODY, NOW, "outro"), SECRET, NOW)).toBe(false)
    expect(verifyPluggySignature(BODY, null, SECRET, NOW)).toBe(false)
    expect(verifyPluggySignature(BODY, `t=${NOW},v1=abc`, SECRET, NOW)).toBe(false)
  })

  it("recusa entrega com mais de 5 minutos", () => {
    expect(verifyPluggySignature(BODY, sign(BODY, NOW - 300), SECRET, NOW)).toBe(true)
    expect(verifyPluggySignature(BODY, sign(BODY, NOW - 301), SECRET, NOW)).toBe(false)
  })
})
