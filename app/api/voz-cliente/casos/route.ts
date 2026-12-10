import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { crearCaso } from '@/lib/voz-cliente/panel-casos'
import { leerFiltrosVoz, whereVoz } from '@/lib/voz-cliente/panel-filtros'
import { objeto, VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozCasos')
    if (auth.rechazo) return auth.rechazo
    try {
        const f = leerFiltrosVoz(new URL(request.url).searchParams)
        const [pendientes, reseñasCriticas] = await Promise.all([prisma.vozCaso.findMany({ where: { opinion: { is: whereVoz(f) }, estado: { notIn: ['RESUELTA', 'CERRADA_SIN_INTERVENCION'] } },
            select: { id: true, estado: true, prioridad: true, responsableId: true, seguimientoAt: true, createdAt: true,
                opinion: { select: { id: true, calificacion: true, riesgoAlimentario: true, createdAt: true, ubicacion: { select: { nombre: true } } } } },
            orderBy: [{ prioridad: 'desc' }, { createdAt: 'asc' }], take: 100 }),
            prisma.vozOpinion.findMany({ where: { AND: [whereVoz(f), { caso: { is: null } }, { OR: [
                { riesgoAlimentario: true }, { calificacion: { lte: 2 } }, { recompra: 'NO' }, { comentario: { not: null } },
                { respuestas: { some: { pregunta: { tipo: 'ASPECTO' }, OR: [{ valor: { equals: 1 } }, { valor: { equals: 2 } }] } } },
            ] }] },
                select: { id: true, prioridad: true, calificacion: true, riesgoAlimentario: true, recompra: true, comentario: true,
                    respuestas: { where: { pregunta: { tipo: 'ASPECTO' }, OR: [{ valor: { equals: 1 } }, { valor: { equals: 2 } }] }, select: { id: true }, take: 1 },
                    ubicacion: { select: { nombre: true } } },
                orderBy: [{ riesgoAlimentario: 'desc' }, { prioridad: 'desc' }, { createdAt: 'asc' }], take: 100 })])
        const config = await prisma.vozConfiguracion.findUnique({ where: { clave: 'general' }, select: { valor: true } })
        const plazo = Number((config?.valor as Record<string, unknown> | null)?.plazoResolucionHoras ?? 72)
        const ahora = Date.now()
        return NextResponse.json({ pendientes: [...reseñasCriticas.map(o => ({ id: o.id, estado: 'SIN_CASO', prioridad: o.prioridad, opinion: { id: o.id, calificacion: o.calificacion, ubicacion: o.ubicacion },
            alertas: [o.riesgoAlimentario ? 'Posible riesgo alimentario' : null, o.calificacion <= 2 ? 'Reseña crítica' : null,
                o.respuestas.length ? 'Aspecto de 1 o 2 estrellas' : null, o.recompra === 'NO' ? 'No volvería a elegirnos' : null,
                o.comentario ? 'Comentario pendiente de clasificación' : null, 'Sin caso'].filter(Boolean) })),
            ...pendientes.map(c => ({ ...c, alertas: [
            c.opinion.riesgoAlimentario ? 'Posible riesgo alimentario' : null,
            c.opinion.calificacion <= 2 ? 'Reseña crítica' : null,
            !c.responsableId ? 'Sin responsable' : null,
            c.seguimientoAt && c.seguimientoAt.getTime() < ahora ? 'Seguimiento vencido' : null,
            c.createdAt.getTime() + plazo * 3600000 < ahora ? 'Fuera de plazo' : null,
        ].filter(Boolean) }))] }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}

export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozCasos')
    if (auth.rechazo) return auth.rechazo
    try {
        const d = objeto(await request.json())
        if (typeof d.opinionId !== 'string' || Object.keys(d).some(k => k !== 'opinionId')) throw new VozClienteError('Opinión inválida.')
        return NextResponse.json(await crearCaso(d.opinionId, auth.user.id!), { status: 201, headers: { 'Cache-Control': 'no-store' } })
    } catch (error) { return errorVoz(error) }
}
