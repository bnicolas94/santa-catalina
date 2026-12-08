import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozVer')
    if (auth.rechazo) return auth.rechazo
    try {
        const params = new URL(request.url).searchParams
        const pagina = Number(params.get('pagina') ?? 1)
        if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > 100000) throw new VozClienteError('Página inválida.')
        const [total, opiniones] = await prisma.$transaction([
            prisma.vozOpinion.count(),
            prisma.vozOpinion.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (pagina - 1) * 20, take: 20,
                select: { id: true, tipo: true, createdAt: true, calificacion: true, recompra: true, comentario: true,
                    prioridad: true, revisadaAt: true, ubicacion: { select: { nombre: true } },
                    pedidoExterno: { select: { externalId: true, hoja: true, modalidad: true, canal: true } },
                    caso: { select: { estado: true, responsableId: true } } } }),
        ])
        return NextResponse.json({ opiniones, total, pagina }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
