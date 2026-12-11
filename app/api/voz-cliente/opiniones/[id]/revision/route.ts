import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { Prisma } from '@prisma/client'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const auth = await autorizarVoz('permisoVozCasos')
    if (auth.rechazo) return auth.rechazo
    try {
        await leerJsonVoz(request, 4096)
        const { id } = await params
        return NextResponse.json(await prisma.$transaction(async tx => {
            const opinion = await tx.vozOpinion.findUnique({ where: { id }, select: { id: true } })
            if (!opinion) throw new VozClienteError('Opinión no encontrada.', 404)
            const cambio = await tx.vozOpinion.updateMany({ where: { id, revisadaAt: null }, data: { revisadaAt: new Date() } })
            if (cambio.count) await tx.vozAuditoria.create({ data: { entidad: 'OPINION', entidadId: id, accion: 'REVISAR', actorId: auth.user.id!, detalle: { revisada: true } } })
            return { revisada: true, yaRevisada: !cambio.count }
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }), { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) { return errorVoz(error) }
}
