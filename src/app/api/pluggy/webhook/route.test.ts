import { createHmac } from "node:crypto"
import { beforeEach, describe, expect, it, vi } from "vitest"

const afterCallbacks = vi.hoisted(() => [] as (() => Promise<void>)[])
const webhook = vi.hoisted(() => ({
  recordEvent: vi.fn(),
  processEvent: vi.fn(),
  retryPendingEvents: vi.fn(),
}))

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (cb: () => Promise<void>) => afterCallbacks.push(cb),
}))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }))
vi.mock("@/lib/pluggy/client", () => ({ getPluggyClient: () => ({}) }))
vi.mock("@/lib/pluggy/webhook", async (original) => ({
  ...(await original<typeof import("@/lib/pluggy/webhook")>()),
  ...webhook,
}))

import { POST } from "./route"

const SECRET = "whsec_teste"
const BODY = JSON.stringify({ eventId: "e-1", event: "transactions/created" })

function request(body = BODY, secret = SECRET) {
  const t = Math.floor(Date.now() / 1000)
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")
  return new Request("https://app.test/api/pluggy/webhook", {
    method: "POST",
    body,
    headers: { "X-Pluggy-Signature": `t=${t},v1=${v1}` },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  afterCallbacks.length = 0
  vi.stubEnv("PLUGGY_WEBHOOK_SECRET", SECRET)
  vi.spyOn(console, "error").mockImplementation(() => {})
  webhook.recordEvent.mockResolvedValue(true)
})

describe("POST /api/pluggy/webhook", () => {
  it("registra o evento, responde 200 e processa depois", async () => {
    const res = await POST(request())
    expect(res.status).toBe(200)
    expect(webhook.recordEvent).toHaveBeenCalledOnce()
    expect(webhook.processEvent).not.toHaveBeenCalled()
    await afterCallbacks[0]()
    expect(webhook.processEvent).toHaveBeenCalledOnce()
    expect(webhook.retryPendingEvents).toHaveBeenCalledOnce()
  })

  it("não processa de novo um evento repetido", async () => {
    webhook.recordEvent.mockResolvedValue(false)
    expect((await POST(request())).status).toBe(200)
    await afterCallbacks[0]()
    expect(webhook.processEvent).not.toHaveBeenCalled()
  })

  it("recusa assinatura inválida com 401", async () => {
    expect((await POST(request(BODY, "outro"))).status).toBe(401)
    expect(webhook.recordEvent).not.toHaveBeenCalled()
  })

  it("responde 5XX, que o Pluggy reenvia, sem segredo ou com o banco fora", async () => {
    webhook.recordEvent.mockRejectedValue(new Error("banco fora"))
    expect((await POST(request())).status).toBe(500)
    vi.stubEnv("PLUGGY_WEBHOOK_SECRET", "")
    expect((await POST(request())).status).toBe(503)
  })
})
