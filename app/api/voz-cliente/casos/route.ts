import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { crearCaso } from '@/lib/voz-cliente/panel-casos'
import { Prisma } from '@prisma/client'
import { obtenerConfiguracionVoz } from '@/lib/voz-cliente/configuracion'
import { objeto, VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozCasos')
    if (auth.rechazo) return auth.rechazo
    try {
        const p = new URL(request.url).searchParams
        const pagina = Number(p.get('pagina') ?? 1), tamano = Number(p.get('tamano') ?? 100)
        if (!Number.isSafeInteger(pagina) || pagina < 1 || !Number.isSafeInteger(tamano) || tamano < 1 || tamano > 100) throw new VozClienteError('Paginación inválida.')
        const comunes: Prisma.VozOpinionWhereInput = p.get('sucursal') ? { ubicacionId: p.get('sucursal') === 'sin_identificar' ? null : p.get('sucursal')! } : {}
        const prioridad = p.get('prioridad'), responsable = p.get('responsable'), estado = p.get('estado')
        if (prioridad && !['BAJA', 'MEDIA', 'ALTA', 'CRITICA'].includes(prioridad)) throw new VozClienteError('Prioridad inválida.')
        if (estado && !['SIN_CASO', 'NUEVA', 'REVISADA', 'PENDIENTE_CONTACTO', 'EN_GESTION'].includes(estado)) throw new VozClienteError('Estado inválido.')
        const casosWhere: Prisma.VozCasoWhereInput = { opinion: { is: comunes }, estado: estado && estado !== 'SIN_CASO' ? estado as 'NUEVA' : { notIn: ['RESUELTA', 'CERRADA_SIN_INTERVENCION'] },
            ...(prioridad ? { prioridad: prioridad as 'BAJA' } : {}), ...(responsable ? { responsableId: responsable === 'sin_asignar' ? null : responsable } : {}) }
        const sinCasoWhere: Prisma.VozOpinionWhereInput = { AND: [comunes, { OR: [
            { riesgoAlimentario: true }, { calificacion: { lte: 2 } }, { recompra: 'NO' }, { comentario: { not: null } },
            { categorias: { some: { categoria: { codigo: { not: 'ninguno' } } } } },
            { respuestas: { some: { pregunta: { tipo: 'ASPECTO' }, OR: [{ valor: { equals: 1 } }, { valor: { equals: 2 } }] } } },
        ] }], caso: { is: null }, OR: [{ revisadaAt: null }, { riesgoAlimentario: true }], ...(prioridad ? { prioridad: prioridad as 'BAJA' } : {}) }
        const incluirSinCaso = !estado || estado === 'SIN_CASO'
        const incluirCasos = estado !== 'SIN_CASO'
        // En el fixture grande, el plan de clasificación dedicaba más tiempo a JIT que a ejecutar el filtro.
        const clasificar = <T,>(consulta: (tx: Prisma.TransactionClient) => Promise<T>) =>
            prisma.$transaction(async tx => {
                await tx.$executeRaw`SET LOCAL jit = off`
                return consulta(tx)
            })
        const [totalCasos, totalSinCaso] = await Promise.all([incluirCasos ? prisma.vozCaso.count({ where: casosWhere }) : 0,
            incluirSinCaso && (!responsable || responsable === 'sin_asignar') ? clasificar(tx => tx.vozOpinion.count({ where: sinCasoWhere })) : 0])
        const [pendientes, reseñasCriticas] = await Promise.all([incluirCasos ? prisma.vozCaso.findMany({ where: casosWhere,
            select: { id: true, estado: true, prioridad: true, responsableId: true, seguimientoAt: true, createdAt: true,
                opinion: { select: { id: true, calificacion: true, riesgoAlimentario: true, createdAt: true, ubicacion: { select: { nombre: true } } } } },
            orderBy: [{ prioridad: 'desc' }, { createdAt: 'asc' }], skip: Math.max(0, (pagina - 1) * tamano - totalSinCaso), take: tamano }) : [],
            incluirSinCaso && (!responsable || responsable === 'sin_asignar') ? clasificar(tx => tx.vozOpinion.findMany({ where: sinCasoWhere,
                select: { id: true, prioridad: true, calificacion: true, riesgoAlimentario: true, recompra: true, comentario: true,
                    respuestas: { where: { pregunta: { tipo: 'ASPECTO' }, OR: [{ valor: { equals: 1 } }, { valor: { equals: 2 } }] }, select: { id: true }, take: 1 },
                    categorias: { where: { categoria: { codigo: { not: 'ninguno' } } }, select: { categoria: { select: { nombre: true } } } },
                    ubicacion: { select: { nombre: true } } },
                orderBy: [{ riesgoAlimentario: 'desc' }, { prioridad: 'desc' }, { createdAt: 'asc' }], skip: (pagina - 1) * tamano, take: tamano })) : []])
        const config = await obtenerConfiguracionVoz()
        const plazo = Number((config.valor as Record<string, unknown>).plazoResolucionHoras)
        const ahora = Date.now()
        const [sinResponsable, seguimientosVencidos, fueraPlazo, riesgos] = await Promise.all([
            prisma.vozCaso.count({ where: { ...casosWhere, responsableId: null } }),
            prisma.vozCaso.count({ where: { ...casosWhere, seguimientoAt: { lt: new Date(ahora) } } }),
            prisma.vozCaso.count({ where: { ...casosWhere, createdAt: { lt: new Date(ahora - plazo * 3600000) } } }),
            prisma.vozOpinion.count({ where: { AND: [comunes, { riesgoAlimentario: true }, { OR: [{ caso: { is: null } }, { caso: { is: { estado: { notIn: ['RESUELTA', 'CERRADA_SIN_INTERVENCION'] } } } }] }] } }),
        ])
        return NextResponse.json({ total: totalCasos + totalSinCaso, pagina, tamano, resumen: { sinCaso: totalSinCaso, casosPendientes: totalCasos, sinResponsable, seguimientosVencidos, fueraPlazo, riesgos }, pendientes: [...reseñasCriticas.map(o => ({ id: o.id, estado: 'SIN_CASO', prioridad: o.prioridad, opinion: { id: o.id, calificacion: o.calificacion, ubicacion: o.ubicacion },
            alertas: [o.riesgoAlimentario ? 'Posible riesgo alimentario' : null, o.calificacion <= 2 ? 'Reseña crítica' : null,
                o.respuestas.length ? 'Aspecto de 1 o 2 estrellas' : null, o.recompra === 'NO' ? 'No volvería a elegirnos' : null,
                o.categorias.length ? `Disconformidad: ${o.categorias.map(c => c.categoria.nombre).join(', ')}` : null,
                o.comentario ? 'Comentario pendiente de clasificación' : null, 'Sin caso'].filter(Boolean) })),
            ...pendientes.slice(0, Math.max(0, tamano - reseñasCriticas.length)).map(c => ({ ...c, alertas: [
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
        const d = objeto(await leerJsonVoz(request))
        if (typeof d.opinionId !== 'string' || Object.keys(d).some(k => k !== 'opinionId')) throw new VozClienteError('Opinión inválida.')
        return NextResponse.json(await crearCaso(d.opinionId, auth.user.id!), { status: 201, headers: { 'Cache-Control': 'no-store' } })
    } catch (error) { return errorVoz(error) }
}
