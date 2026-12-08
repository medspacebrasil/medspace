import { describe, it, expect, vi, beforeEach } from "vitest"
import { createMockPrisma, type MockPrisma } from "../../helpers/db"
import { testSession } from "../../helpers/auth"

/**
 * Regressao (08/12/2026): excluir anuncio pelo painel tem que cancelar o pedido
 * sem pagamento ANTES do delete. Depois do delete o pedido perde o vinculo
 * (SetNull) e a cobranca continua pagavel no Asaas para um anuncio que nao
 * existe mais. A correcao de 06/12 cobriu deleteListing e DELETE
 * /api/anuncios/[id]; aparelho e educacao (que tambem passam pela cobranca)
 * tinham ficado de fora.
 */

let mockPrisma: MockPrisma
const mockCancelar = vi.fn()

vi.mock("@/lib/db", () => ({
  prisma: new Proxy({}, { get: (_, p) => mockPrisma[p as keyof MockPrisma] }),
}))
vi.mock("@/lib/auth", () => ({ auth: vi.fn().mockResolvedValue(testSession) }))
vi.mock("@/lib/billing/orders", () => ({
  cancelarPedidosPendentes: (...a: unknown[]) => mockCancelar(...a),
}))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT")
  }),
}))

import { deleteListing } from "@/app/painel/anuncios/actions"
import { deleteEquipment } from "@/app/painel/aparelhos/actions"
import { deleteEducation } from "@/app/painel/educacao/actions"

function form(id: string) {
  const fd = new FormData()
  fd.set("id", id)
  return fd
}

const casos: [string, (fd: FormData) => Promise<void>, string][] = [
  ["deleteListing (sala)", deleteListing, "CLINIC"],
  ["deleteEquipment (aparelho)", deleteEquipment, "EQUIPMENT"],
  ["deleteEducation (educacao)", deleteEducation, "EDUCATION"],
]

describe("excluir anuncio pelo painel cancela cobranca pendente antes do delete", () => {
  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockCancelar.mockReset()
  })

  for (const [nome, acao, tipo] of casos) {
    it(`${nome}: cancela pedidos do anuncio e so depois exclui`, async () => {
      mockPrisma.listing.findUnique.mockResolvedValue({
        clinicId: "clinic-1",
        type: tipo,
        slug: "s",
      })
      const ordem: string[] = []
      mockCancelar.mockImplementation(async () => {
        ordem.push("cancelar")
      })
      mockPrisma.listing.delete.mockImplementation(async () => {
        ordem.push("delete")
      })

      await expect(acao(form("lst-1"))).rejects.toThrow("NEXT_REDIRECT")

      expect(mockCancelar).toHaveBeenCalledWith({ listingId: "lst-1" })
      expect(ordem).toEqual(["cancelar", "delete"])
    })

    it(`${nome}: anuncio de outra clinica nao cancela nem exclui`, async () => {
      mockPrisma.listing.findUnique.mockResolvedValue({
        clinicId: "outra",
        type: tipo,
        slug: "s",
      })
      await expect(acao(form("lst-1"))).rejects.toThrow()
      expect(mockCancelar).not.toHaveBeenCalled()
      expect(mockPrisma.listing.delete).not.toHaveBeenCalled()
    })
  }
})
