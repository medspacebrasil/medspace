import { describe, it, expect, vi, beforeEach } from "vitest"
import { createMockPrisma, type MockPrisma } from "../../helpers/db"

let mockPrisma: MockPrisma
const sendReset = vi.fn()

vi.mock("@/lib/db", () => ({
  prisma: new Proxy({}, { get: (_, p) => mockPrisma[p as keyof MockPrisma] }),
}))
vi.mock("@/lib/email", () => ({ sendPasswordResetEmail: (...a: unknown[]) => sendReset(...a) }))
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: async () => ({ success: true }),
  getClientIp: async () => "1.1.1.1",
  RATE_LIMITS: { passwordReset: {}, register: {} },
}))
// Host forjado pelo atacante: nada disto pode chegar ao link do e-mail.
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ host: "evil.example", "x-forwarded-host": "evil.example", "x-forwarded-proto": "http" }),
}))
const signIn = vi.fn()
vi.mock("@/lib/auth", () => ({ signIn: (...a: unknown[]) => signIn(...a), auth: vi.fn() }))

import { requestPasswordReset } from "@/app/(auth)/recuperar-senha/actions"
import { registerClinic } from "@/app/(auth)/actions"

function form(obj: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(obj)) f.append(k, v)
  return f
}

function prismaComFindFirst() {
  return createMockPrisma()
}

describe("reset de senha: link nao deriva do Host", () => {
  beforeEach(() => {
    mockPrisma = prismaComFindFirst()
    sendReset.mockReset()
    mockPrisma.user.findFirst.mockResolvedValue({ id: "u1", email: "Dr@Clinica.com" })
  })

  it("sem NEXT_PUBLIC_APP_URL usa a constante, nunca o header", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "")
    await requestPasswordReset({ success: false }, form({ email: "dr@clinica.com" }))
    const url = sendReset.mock.calls[0][1] as string
    expect(url).not.toContain("evil.example")
    expect(url.startsWith("https://medspacebrasil.com.br/redefinir-senha?token=")).toBe(true)
  })

  it("com NEXT_PUBLIC_APP_URL usa ela", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.exemplo.com/")
    await requestPasswordReset({ success: false }, form({ email: "dr@clinica.com" }))
    expect(sendReset.mock.calls[0][1]).toMatch(/^https:\/\/app\.exemplo\.com\/redefinir-senha\?token=/)
  })

  it("busca o usuario sem diferenciar maiusculas (conta cadastrada com maiuscula)", async () => {
    await requestPasswordReset({ success: false }, form({ email: "DR@Clinica.com" }))
    const where = mockPrisma.user.findFirst.mock.calls[0][0].where
    expect(where.email).toEqual({ equals: "dr@clinica.com", mode: "insensitive" })
    expect(sendReset).toHaveBeenCalled()
  })
})

describe("cadastro normaliza e-mail", () => {
  beforeEach(() => {
    mockPrisma = prismaComFindFirst()
    signIn.mockReset()
    signIn.mockResolvedValue(undefined)
  })
  const dados = {
    email: "Dra.Maria@Clinica.COM",
    password: "senhaforte123",
    name: "Maria Silva",
    advertiserType: "MEDICO",
    clinicName: "Clinica Maria",
    document: "52998224725",
    whatsapp: "11999998888",
    city: "Sao Paulo",
    state: "SP",
    neighborhood: "Centro",
    acceptTerms: "on",
  }

  it("grava em minusculas e checa duplicidade sem diferenciar caixa", async () => {
    mockPrisma.user.findFirst.mockResolvedValue(null)
    mockPrisma.user.create.mockResolvedValue({})
    await registerClinic({ success: false }, form(dados))
    expect(mockPrisma.user.findFirst.mock.calls[0][0].where.email).toEqual({
      equals: "dra.maria@clinica.com",
      mode: "insensitive",
    })
    expect(mockPrisma.user.create.mock.calls[0][0].data.email).toBe("dra.maria@clinica.com")
    expect(signIn.mock.calls[0][1].email).toBe("dra.maria@clinica.com")
  })

  it("rejeita e-mail ja cadastrado com outra caixa", async () => {
    mockPrisma.user.findFirst.mockResolvedValue({ id: "u1" })
    const r = await registerClinic({ success: false }, form(dados))
    expect(r.errors?.email).toBeTruthy()
    expect(mockPrisma.user.create).not.toHaveBeenCalled()
  })
})
