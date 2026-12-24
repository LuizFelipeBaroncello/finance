import { describe, expect, it } from "vitest"
import { belongsToAnotherUser } from "./register"

const USER = "11111111-1111-4111-8111-111111111111"

describe("belongsToAnotherUser", () => {
  it("aceita o item criado pelo próprio usuário no widget", () => {
    expect(belongsToAnotherUser(USER, USER)).toBe(false)
  })

  it("recusa o item criado no widget por outro usuário", () => {
    expect(belongsToAnotherUser("22222222-2222-4222-8222-222222222222", USER)).toBe(true)
  })

  it("aceita item do Meu Pluggy, que traz um e-mail, e item sem dono", () => {
    expect(belongsToAnotherUser("alguem@example.com", USER)).toBe(false)
    expect(belongsToAnotherUser(null, USER)).toBe(false)
  })
})
