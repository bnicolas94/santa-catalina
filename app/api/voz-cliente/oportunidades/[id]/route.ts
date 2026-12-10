import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { cambiarOportunidad } from '@/lib/voz-cliente/oportunidades'
import { VozClienteError } from '@/lib/voz-cliente/reglas'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    const auth = await autorizarVoz('permisoVozOportunidades')
    if (auth.rechazo) return auth.rechazo
    try {
        const { id } = await params
        const oportunidad = await prisma.vozOportunidad.findUnique({ where: { id }, include: {
            categoria: { select: { id: true, nombre: true } }, ubicacion: { select: { id: true, nombre: true } },
            opiniones: { select: { opinion: { select: { id: true, calificacion: true, createdAt: true, comentario: true, riesgoAlimentario: true,
                categorias: { select: { categoria: { select: { nombre: true } } } }, respuestas: { select: { pregunta: { select: { texto: true, tipo: true } }, valor: true } },
                caso: { select: { id: true, estado: true, errorConfirmado: true } } } } } },
            acciones: { orderBy: { createdAt: 'asc' } }, evaluaciones: { orderBy: { createdAt: 'desc' } }, eventos: { orderBy: { createdAt: 'desc' } },
            errores: { select: { registro: { select: { id: true, fecha: true } } } }, reincideDe: { select: { id: true, titulo: true } },
            exclusiones: { select: { opinionId: true, motivo: true, actorId: true, creadaAt: true, revertidaAt: true, reversionMotivo: true } },
            relacionadas: { select: { id: true, titulo: true, estado: true, acciones: { select: { id: true, descripcion: true, estado: true } },
                evaluaciones: { select: { id: true, resultado: true } } } },
            principal: { select: { id: true, titulo: true } },
        } })
        if (!oportunidad) throw new VozClienteError('Oportunidad inexistente.', 404)
        const verOriginales = tienePermisoEnSesion(auth.session, 'permisoVozVer')
        return NextResponse.json({ ...oportunidad, opiniones: oportunidad.opiniones.map(x => ({ opinion: { ...x.opinion,
            comentario: verOriginales ? x.opinion.comentario : null,
            respuestas: verOriginales ? x.opinion.respuestas : [] } })) }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const auth = await autorizarVoz('permisoVozOportunidades')
    if (auth.rechazo) return auth.rechazo
    try { return NextResponse.json(await cambiarOportunidad((await params).id, await request.json(), auth.user.id!), { headers: { 'Cache-Control': 'no-store' } }) }
    catch (error) { return errorVoz(error) }
}
