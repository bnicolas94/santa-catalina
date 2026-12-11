import { aplicarAccesosOperativos, permisosDesdeRol } from '@/lib/auth/permisosRol'
import { aplicarPermisosIndividuales } from '@/lib/auth/permisosEmpleado'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import type { Session } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import type { PermissionKey } from '@/lib/access-control'
import { VozClienteError } from './reglas'

export function autorizarVoz(permiso: PermissionKey) {
    return autorizarVozAlguno([permiso])
}

type DependenciasAutorizacion = {
    getSession: () => Promise<Session | null>
    db: typeof prisma
}

export async function resolverPermisosVoz(session: Session | null, permisos: PermissionKey[], db: typeof prisma = prisma) {
        const id = (session?.user as { id?: string } | undefined)?.id
        if (!id) return { rechazo: NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 }) }
        const empleado = await db.empleado.findUnique({ where: { id }, select: {
            activo: true, rol: true, rolRel: true, ubicacion: { select: { tipo: true } },
            permisosIndividuales: { select: { clave: true, permitido: true } },
        } })
        if (!empleado?.activo) return { rechazo: NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 }) }
        const asignado = empleado.rolRel ?? await db.rolEmpleado.findFirst({
            where: { nombre: { equals: empleado.rol, mode: 'insensitive' } },
        })
        const rol = asignado?.nombre || empleado.rol
        const base = permisosDesdeRol(asignado)
        const permisosActuales = aplicarAccesosOperativos(rol.toUpperCase() === 'ADMIN' ? base :
            aplicarPermisosIndividuales(base, empleado.permisosIndividuales), empleado.ubicacion?.tipo)
        const user = { ...session?.user, id, rol, permisos: permisosActuales }
        const sesionActual = { ...session, user }
        if (!permisos.some(permiso => tienePermisoEnSesion(sesionActual, permiso))) {
            return { rechazo: NextResponse.json({ error: 'No tenés permiso para esta acción.' }, { status: 403 }) }
        }
        return { user, session: sesionActual }
}

export async function autorizarVozAlguno(permisos: PermissionKey[], dependencias?: Partial<DependenciasAutorizacion>) {
    try {
        const session = await (dependencias?.getSession ?? (() => getServerSession(authOptions)))()
        return await resolverPermisosVoz(session, permisos, dependencias?.db ?? prisma)
    } catch {
        return { rechazo: NextResponse.json({ error: 'No se pudieron verificar tus permisos.', retentar: true }, { status: 503 }) }
    }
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

export function errorConflictoPublico(error: VozClienteError) {
    return NextResponse.json({ error: error.message, codigo: 'CONFLICTO_SERIALIZACION' }, { status: 409 })
}
