import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozOportunidades'); if (auth.rechazo) return auth.rechazo
    try {
        const q = (new URL(request.url).searchParams.get('q') ?? '').trim()
        if (q.length < 3 || q.length > 100) throw new VozClienteError('Ingresá al menos tres caracteres (máximo 100).')
        const verTexto = tienePermisoEnSesion(auth.session, 'permisoVozVer')
        const opiniones = await prisma.vozOpinion.findMany({ where: { OR: [
            { id: { contains: q, mode: 'insensitive' } },
            { categorias: { some: { categoria: { nombre: { contains: q, mode: 'insensitive' } } } } },
            ...(verTexto ? [{ comentario: { contains: q, mode: 'insensitive' as const } }] : []),
        ] }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, calificacion: true, createdAt: true,
            ubicacion: { select: { nombre: true } }, categorias: { select: { categoria: { select: { nombre: true } } } },
            ...(verTexto ? { comentario: true } : {}) } })
        return NextResponse.json({ opiniones }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
