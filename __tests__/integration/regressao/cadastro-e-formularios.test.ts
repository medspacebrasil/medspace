import { describe, it, expect, vi, beforeEach } from "vitest"
import { redirect } from "next/navigation"
import { createMockPrisma, type MockPrisma } from "../../helpers/db"
import { echoFormValues } from "@/lib/form-values"

/**
 * Regressoes do cadastro e dos formularios:
 *
 * - 04a0a6d (08/04): o redirect do auto-login depois do cadastro e um erro
 *   especial do Next. Se a action o tratar como falha, a pessoa nao vai para
 *   o painel e ve "nao conseguimos entrar". isRedirectError tem que vir antes
 *   de qualquer outro tratamento.
 * - 850b9e7 (10/07): depois de erro de validacao o formulario volta preenchido
 *   (echoFormValues), mas senha nunca volta para o navegador.
 */

let mockPrisma: MockPrisma
const signIn = vi.fn()

vi.mock("@/lib/db", () => ({
  prisma: new Proxy({}, { get: (_, p) => mockPrisma[p as keyof MockPrisma] }),
}))
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: async () => ({ success: true }),
  getClientIp: async () => "1.1.1.1",
  RATE_LIMITS: { register: {} },
}))
vi.mock("@/lib/auth", () => ({ signIn: (...a: unknown[]) => signIn(...a), auth: vi.fn() }))

import { registerClinic } from "@/app/(auth)/actions"

const dados: Record<string, string> = {
  email: "dra.maria@clinica.com",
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

function form(obj: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(obj)) f.append(k, v)
  return f
}

function erroDeRedirect(): unknown {
  try {
    redirect("/painel?welcome=1")
  } catch (e) {
    return e
  }
  throw new Error("redirect() deveria lancar")
}

describe("cadastro: auto-login redireciona para o painel", () => {
  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockPrisma.user.findFirst.mockResolvedValue(null)
    mockPrisma.user.create.mockResolvedValue({})
    signIn.mockReset()
  })

  it("o redirect do signIn passa adiante (nao vira mensagem de falha)", async () => {
    const e = erroDeRedirect()
    signIn.mockRejectedValue(e)
    await expect(registerClinic({ success: false }, form(dados))).rejects.toBe(e)
  })

  it("falha real do auto-login vira aviso verde, com a conta criada", async () => {
    signIn.mockRejectedValue(new Error("CredentialsSignin"))
    const r = await registerClinic({ success: false }, form(dados))
    expect(r.success).toBe(false)
    expect(r.info).toMatch(/conta foi criada/i)
    expect(r.errors).toBeUndefined()
    expect(r.values?.password).toBeUndefined()
  })

  it("erro de validacao devolve o que foi digitado, sem a senha", async () => {
    const r = await registerClinic({ success: false }, form({ ...dados, email: "invalido" }))
    expect(r.errors?.email).toBeTruthy()
    expect(r.values?.clinicName).toBe("Clinica Maria")
    expect(r.values?.city).toBe("Sao Paulo")
    expect(r.values).not.toHaveProperty("password")
    expect(mockPrisma.user.create).not.toHaveBeenCalled()
  })
})

describe("echoFormValues", () => {
  it("nunca ecoa campo de senha e junta multivalor com virgula", () => {
    const f = new FormData()
    f.append("title", "Sala 1")
    f.append("password", "x")
    f.append("confirmPassword", "x")
    f.append("currentPassword", "x")
    f.append("newPassword", "x")
    f.append("specialtyIds", "a")
    f.append("specialtyIds", "b")
    f.append("foto", new File(["1"], "a.png"))
    expect(echoFormValues(f)).toEqual({ title: "Sala 1", specialtyIds: "a,b" })
  })
})
