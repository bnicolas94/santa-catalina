import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import type { PermissionKey } from '@/lib/access-control'
import { VozClienteError } from './reglas'

export async function autorizarVoz(permiso: PermissionKey) {
    const session = await getServerSession(authOptions)
    const user = session?.user as { id?: string; rol?: string } | undefined
    if (!user?.id) return { rechazo: NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 }) }
    if (!await prisma.empleado.findFirst({ where: { id: user.id, activo: true }, select: { id: true } })) {
        return { rechazo: NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 }) }
    }
    if (!tienePermisoEnSesion(session, permiso)) return { rechazo: NextResponse.json({ error: 'No tenés permiso para esta acción.' }, { status: 403 }) }
    return { user, session }
}

export async function autorizarVozAlguno(permisos: PermissionKey[]) {
    const session = await getServerSession(authOptions)
    const user = session?.user as { id?: string; rol?: string } | undefined
    if (!user?.id) return { rechazo: NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 }) }
    if (!await prisma.empleado.findFirst({ where: { id: user.id, activo: true }, select: { id: true } })) {
        return { rechazo: NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 }) }
    }
    if (!permisos.some(permiso => tienePermisoEnSesion(session, permiso))) return { rechazo: NextResponse.json({ error: 'No tenés permiso para esta acción.' }, { status: 403 }) }
    return { user, session }
}

export function errorVoz(error: unknown) {
    if (error instanceof VozClienteError) return NextResponse.json({ error: error.message }, { status: error.status })
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 })
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') return NextResponse.json({ error: 'Ya existe un registro equivalente.' }, { status: 409 })
        if (error.code === 'P2025') return NextResponse.json({ error: 'Registro no encontrado.' }, { status: 404 })
        if (error.code === 'P2034') return NextResponse.json({ error: 'Cambio simultáneo. Volvé a intentar.' }, { status: 409 })
    }
    // El error original puede contener SQL, parámetros o datos de contacto.
    console.error('Error en Voz del cliente:', error instanceof Prisma.PrismaClientKnownRequestError
        ? { tipo: 'Prisma', codigo: error.code } : { tipo: error instanceof Error ? error.name : 'desconocido' })
    return NextResponse.json({ error: 'No se pudo completar la operación.' }, { status: 500 })
}
