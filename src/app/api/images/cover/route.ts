import { NextResponse } from "next/server"
import { revalidateTag } from "next/cache"
import { requireWriteSession } from "@/lib/auth/guards"
import { prisma } from "@/lib/db"

export async function POST(request: Request) {
  const { session, response } = await requireWriteSession()
  if (response) return response
  const isAdmin = session.user.role === "ADMIN"

  const { imageId } = (await request.json()) as { imageId?: string }
  if (!imageId) {
    return NextResponse.json({ error: "Imagem não informada" }, { status: 400 })
  }

  const image = await prisma.listingImage.findUnique({
    where: { id: imageId },
    include: { listing: { select: { clinicId: true } } },
  })

  if (!image || (!isAdmin && image.listing.clinicId !== session.user.clinicId)) {
    return NextResponse.json({ error: "Imagem não encontrada" }, { status: 404 })
  }

  await prisma.$transaction([
    prisma.listingImage.updateMany({
      where: { listingId: image.listingId },
      data: { isCover: false },
    }),
    prisma.listingImage.update({
      where: { id: imageId },
      data: { isCover: true },
    }),
  ])

  revalidateTag("listings", "max")
  return NextResponse.json({ success: true })
}
