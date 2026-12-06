import { describe, it, expect, vi, beforeEach } from "vitest"

const findFirst = vi.fn()
let authorize: (c: unknown, r?: Request) => Promise<unknown>

vi.mock("@/lib/db", () => ({ prisma: { user: { findFirst: (...a: unknown[]) => findFirst(...a) } } }))
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: async () => ({ success: true }),
  RATE_LIMITS: { login: {}, loginEmail: {} },
}))
vi.mock("next-auth/providers/credentials", () => ({
  default: (cfg: { authorize: typeof authorize }) => {
    authorize = cfg.authorize
    return cfg
  },
}))
vi.mock("next-auth", () => ({
  default: () => ({ handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() }),
}))
vi.mock("bcryptjs", () => ({ compare: async () => true }))

describe("login nao diferencia caixa do e-mail", () => {
  beforeEach(async () => {
    findFirst.mockReset()
    await import("@/lib/auth")
  })

  it("busca com mode insensitive e autentica conta gravada com maiuscula", async () => {
    findFirst.mockResolvedValue({
      id: "u1", email: "Dr@Clinica.com", name: "Dr", role: "CLINIC",
      passwordHash: "x", blockedAt: null, clinic: { id: "c1" },
    })
    const user = await authorize({ email: "dr@clinica.com", password: "senhaforte123" })
    expect(findFirst.mock.calls[0][0].where.email).toEqual({
      equals: "dr@clinica.com",
      mode: "insensitive",
    })
    expect(user).toMatchObject({ id: "u1" })
  })
})
