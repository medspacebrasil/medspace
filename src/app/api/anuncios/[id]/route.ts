import { NextResponse } from "next/server"
import { prisma } from "@/lib/db"
import { requireWriteSession } from "@/lib/auth/guards"
import { cancelarPedidosPendentes } from "@/lib/billing/orders"
import { updateListingSchema } from "@/lib/validators"
import { validSpecialtyIds, validEquipmentIds } from "@/lib/listing-taxonomy"

interface RouteContext {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params

  const listing = await prisma.listing.findFirst({
    where: {
      OR: [{ id }, { slug: id }],
      status: "PUBLISHED",
    },
    include: {
      clinic: { select: { name: true } },
      roomType: true,
      specialties: { include: { specialty: true } },
      equipment: { include: { equipment: true } },
      images: { orderBy: [{ isCover: "desc" }, { order: "asc" }] },
    },
  })

  if (!listing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  return NextResponse.json(listing)
}

export async function PUT(request: Request, context: RouteContext) {
  const { session, response } = await requireWriteSession()
  if (response) return response
  if (!session.user.clinicId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await context.params

  const listing = await prisma.listing.findUnique({
    where: { id },
    select: { clinicId: true, status: true },
  })

  if (!listing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const isAdmin = session.user.role === "ADMIN"
  if (listing.clinicId !== session.user.clinicId && !isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await request.json()
    const parsed = updateListingSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      )
    }

    // .partial() ainda injeta os defaults do schema ([], "", false): sem este
    // filtro um PUT so com o titulo apagava especialidades, equipamentos,
    // estado, "todas as especialidades" e RQE. Vale so o que veio no corpo.
    const enviados = new Set(
      body && typeof body === "object" ? Object.keys(body as Record<string, unknown>) : []
    )
    const parcial = Object.fromEntries(
      Object.entries(parsed.data).filter(([k]) => enviados.has(k))
    ) as typeof parsed.data
    const { specialtyIds, equipmentIds, ...data } = parcial
    const specIds = specialtyIds ? await validSpecialtyIds(specialtyIds) : undefined
    const eqIds = equipmentIds ? await validEquipmentIds(equipmentIds) : undefined

    // Anti bait-and-switch: edição do DONO em anúncio aprovado volta à
    // revisão. Inclui AWAITING_PAYMENT e EXPIRED: sem isso, editar depois da
    // aprovação e pagar publicaria conteúdo nunca moderado. Admin é confiável
    // e mantém o status.
    const reReview =
      !isAdmin && ["PUBLISHED", "AWAITING_PAYMENT", "EXPIRED"].includes(listing.status)
        ? { status: "PENDING" as const, reviewedAt: null }
        : {}

    const updated = await prisma.listing.update({
      where: { id },
      data: {
        ...data,
        ...reReview,
        ...(specIds && {
          specialties: {
            deleteMany: {},
            create: specIds.map((sid) => ({ specialtyId: sid })),
          },
        }),
        ...(eqIds && {
          equipment: {
            deleteMany: {},
            create: eqIds.map((eid) => ({ equipmentId: eid })),
          },
        }),
      },
      include: {
        specialties: { include: { specialty: true } },
        equipment: { include: { equipment: true } },
      },
    })

    return NextResponse.json(updated)
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { session, response } = await requireWriteSession()
  if (response) return response
  if (!session.user.clinicId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await context.params

  const listing = await prisma.listing.findUnique({
    where: { id },
    select: { clinicId: true },
  })

  if (!listing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  if (listing.clinicId !== session.user.clinicId && session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  // Antes do delete: depois dele o pedido perde o vínculo e a cobrança
  // continuaria pagável no Asaas (mesmo comportamento da action deleteListing).
  await cancelarPedidosPendentes({ listingId: id })
  await prisma.listing.delete({ where: { id } })

  return new NextResponse(null, { status: 204 })
}
