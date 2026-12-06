import { describe, it, expect, vi, beforeEach } from "vitest"
import { createMockPrisma, type MockPrisma } from "../../helpers/db"
import { testSession } from "../../helpers/auth"

let mockPrisma: MockPrisma
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mockAuthFn: any
const mockCancelar = vi.fn()

vi.mock("@/lib/db", () => ({
  prisma: new Proxy({}, { get: (_, p) => mockPrisma[p as keyof MockPrisma] }),
}))
vi.mock("@/lib/auth", () => ({ auth: (...a: unknown[]) => mockAuthFn(...a) }))
vi.mock("@/lib/billing/orders", () => ({
  cancelarPedidosPendentes: (...a: unknown[]) => mockCancelar(...a),
}))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseAdmin: () => ({}) }))

import { POST as postAnuncio } from "@/app/api/anuncios/route"
import { PUT, DELETE } from "@/app/api/anuncios/[id]/route"
import { POST as postUpload } from "@/app/api/upload/route"
import { DELETE as delImage } from "@/app/api/images/[id]/route"
import { POST as postCover } from "@/app/api/images/cover/route"

const ctx = { params: Promise.resolve({ id: "x" }) }
const jsonReq = (body: unknown) =>
  ({ json: async () => body, formData: async () => new FormData() }) as unknown as Request

describe("rotas /api de escrita reconferem blockedAt", () => {
  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockAuthFn = vi.fn().mockResolvedValue(testSession)
    mockCancelar.mockReset()
  })

  const chamadas: [string, () => Promise<Response>][] = [
    ["POST /api/anuncios", () => postAnuncio(jsonReq({}))],
    ["PUT /api/anuncios/[id]", () => PUT(jsonReq({}), ctx)],
    ["DELETE /api/anuncios/[id]", () => DELETE(jsonReq({}), ctx)],
    ["POST /api/upload", () => postUpload(jsonReq({}))],
    ["DELETE /api/images/[id]", () => delImage(jsonReq({}), ctx)],
    ["POST /api/images/cover", () => postCover(jsonReq({ imageId: "i" }))],
  ]

  for (const [nome, chamar] of chamadas) {
    it(`${nome}: conta bloqueada recebe 403`, async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ blockedAt: new Date() })
      expect((await chamar()).status).toBe(403)
    })
    it(`${nome}: usuario removido recebe 403`, async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null)
      expect((await chamar()).status).toBe(403)
    })
    it(`${nome}: sem sessao recebe 401`, async () => {
      mockAuthFn.mockResolvedValue(null)
      expect((await chamar()).status).toBe(401)
    })
  }

  it("DELETE /api/anuncios/[id] cancela pedidos pendentes antes de excluir", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ blockedAt: null })
    mockPrisma.listing.findUnique.mockResolvedValue({ clinicId: "clinic-1" })
    const ordem: string[] = []
    mockCancelar.mockImplementation(async () => { ordem.push("cancelar") })
    mockPrisma.listing.delete.mockImplementation(async () => { ordem.push("delete") })
    const res = await DELETE(jsonReq({}), ctx)
    expect(res.status).toBe(204)
    expect(mockCancelar).toHaveBeenCalledWith({ listingId: "x" })
    expect(ordem).toEqual(["cancelar", "delete"])
  })
})
