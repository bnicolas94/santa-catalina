import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { crearOportunidad } from '@/lib/voz-cliente/oportunidades'
import { filtrosOportunidad } from '@/lib/voz-cliente/oportunidades-filtros'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { objeto, VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozOportunidades')
    if (auth.rechazo) return auth.rechazo
    try {
        const { where, pagina, tamano, orden } = filtrosOportunidad(new URL(request.url).searchParams)
        const orderBy: Prisma.VozOportunidadOrderByWithRelationInput[] = orden === 'prioridad' ? [{ prioridad: 'desc' }, { createdAt: 'desc' }]
            : orden === 'incidencias' ? [{ casosDetectados: 'desc' }, { createdAt: 'desc' }] : orden === 'limite' ? [{ fechaLimite: 'asc' }, { createdAt: 'desc' }] : [{ createdAt: 'desc' }]
        const [total, oportunidades] = await prisma.$transaction([
            prisma.vozOportunidad.count({ where }),
            prisma.vozOportunidad.findMany({ where, orderBy, skip: (pagina - 1) * tamano, take: tamano,
                select: { id: true, version: true, titulo: true, descripcion: true, origen: true, dimension: true, estado: true, prioridad: true, casosDetectados: true,
                    primeraDeteccionAt: true, ultimaIncidenciaAt: true, createdAt: true, fechaLimite: true, areaResponsable: true, responsableId: true,
                    riesgoAlimentario: true, reincideDeId: true, categoria: { select: { nombre: true } }, ubicacion: { select: { nombre: true } } } }),
        ])
        return NextResponse.json({ total, pagina, tamano, oportunidades }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}

export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozOportunidades')
    if (auth.rechazo) return auth.rechazo
    try {
        const input = objeto(await leerJsonVoz(request))
        if (input?.casoId && !tienePermisoEnSesion(auth.session, 'permisoVozCasos')) throw new VozClienteError('Para usar un caso se requiere el permiso de Gestión de casos.', 403)
        return NextResponse.json(await crearOportunidad(input, auth.user.id!), { status: 201, headers: { 'Cache-Control': 'no-store' } })
    }
    catch (error) { return errorVoz(error) }
}
