import { describe, it, expect, vi, beforeEach } from "vitest"
import { createMockPrisma, type MockPrisma } from "../../helpers/db"
import { testSession } from "../../helpers/auth"

/**
 * Regressao (08/12/2026), copias do bug de 29/07 (cd1f5a1) que tinham sobrado
 * nas rotas /api/anuncios:
 *
 * 1. ID de especialidade/equipamento duplicado ou que nao existe mais
 *    derrubava o salvar inteiro (P2002/P2003 -> 500). O painel e o admin ja
 *    filtravam com validSpecialtyIds/validEquipmentIds; a API nao.
 * 2. PUT parcial ({ title }) apagava especialidades, equipamentos, estado,
 *    "todas as especialidades" e RQE: o schema .partial() ainda injeta os
 *    defaults ([], "", false) e a rota gravava tudo que vinha do parse.
 */

let mockPrisma: MockPrisma

vi.mock("@/lib/db", () => ({
  prisma: new Proxy({}, { get: (_, p) => mockPrisma[p as keyof MockPrisma] }),
}))
vi.mock("@/lib/auth", () => ({ auth: vi.fn().mockResolvedValue(testSession) }))
vi.mock("@/lib/billing/orders", () => ({ cancelarPedidosPendentes: vi.fn() }))

const { POST } = await import("@/app/api/anuncios/route")
const { PUT } = await import("@/app/api/anuncios/[id]/route")

const ctx = { params: Promise.resolve({ id: "listing-1" }) }
const req = (method: string, body: unknown) =>
  new Request("http://localhost:3000/api/anuncios", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

describe("API de anuncios: taxonomia e PUT parcial", () => {
  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockPrisma.specialty.findMany.mockResolvedValue([{ id: "spec-1" }])
    mockPrisma.equipment.findMany.mockResolvedValue([{ id: "eq-1" }])
    mockPrisma.listing.findUnique.mockResolvedValue(null)
    mockPrisma.listing.create.mockResolvedValue({ id: "novo" })
    mockPrisma.listing.update.mockResolvedValue({ id: "listing-1" })
  })

  it("POST grava so IDs existentes e sem duplicata", async () => {
    const res = await POST(
      req("POST", {
        title: "Consultório Teste Centro",
        description: "Sala ampla com ar condicionado",
        city: "São Paulo",
        neighborhood: "Centro",
        whatsapp: "11999998888",
        specialtyIds: ["spec-1", "spec-1", "spec-apagada"],
        equipmentIds: ["eq-1", "eq-velho", "eq-1"],
      })
    )
    expect(res.status).toBe(201)
    const data = mockPrisma.listing.create.mock.calls[0][0].data
    expect(data.specialties.create).toEqual([{ specialtyId: "spec-1" }])
    expect(data.equipment.create).toEqual([{ equipmentId: "eq-1" }])
  })

  it("PUT so com titulo nao mexe em especialidades, equipamentos, estado nem flags", async () => {
    mockPrisma.listing.findUnique.mockResolvedValue({ clinicId: "clinic-1", status: "DRAFT" })
    const res = await PUT(req("PUT", { title: "Titulo Novo Aqui" }), ctx)
    expect(res.status).toBe(200)
    const data = mockPrisma.listing.update.mock.calls[0][0].data
    expect(data.title).toBe("Titulo Novo Aqui")
    expect(data).not.toHaveProperty("specialties")
    expect(data).not.toHaveProperty("equipment")
    expect(data).not.toHaveProperty("state")
    expect(data).not.toHaveProperty("allSpecialties")
    expect(data).not.toHaveProperty("requiresRqe")
  })

  it("PUT com IDs duplicados ou apagados grava so os validos", async () => {
    mockPrisma.listing.findUnique.mockResolvedValue({ clinicId: "clinic-1", status: "DRAFT" })
    const res = await PUT(
      req("PUT", { specialtyIds: ["spec-1", "x", "spec-1"], equipmentIds: ["eq-1", "eq-1"] }),
      ctx
    )
    expect(res.status).toBe(200)
    const data = mockPrisma.listing.update.mock.calls[0][0].data
    expect(data.specialties).toEqual({ deleteMany: {}, create: [{ specialtyId: "spec-1" }] })
    expect(data.equipment).toEqual({ deleteMany: {}, create: [{ equipmentId: "eq-1" }] })
  })
})
