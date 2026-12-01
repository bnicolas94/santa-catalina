import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { normalizarCajasPermitidas, normalizarRolEmpleado, RolEmpleadoValidationError } from '@/lib/empleados/roles'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

export async function GET() {
    try {
        const roles = await prisma.rolEmpleado.findMany({
            orderBy: { nombre: 'asc' },
            include: {
                _count: { select: { empleados: true } },
                cajasPermitidas: { include: { caja: { select: { id: true, tipo: true, nombre: true, activo: true, recibeDepositos: true, ubicacionId: true, ubicacion: { select: { nombre: true, activo: true } } } } } },
            },
        })

        // Si no hay roles, podríamos sembrar los básicos
        if (roles.length === 0) {
            const basicRoles = [
                { nombre: 'ADMIN', permisoPantallaProduccion: true },
                { nombre: 'COORD_PROD', permisoDashboard: true, permisoStock: true, permisoCompras: true, permisoProduccion: true, permisoPantallaProduccion: true },
                { nombre: 'OPERARIO', permisoProduccion: true, permisoPantallaProduccion: true },
                { nombre: 'LOGISTICA', permisoLogistica: true, permisoFlota: true },
                { nombre: 'ADMIN_OPS', permisoDashboard: true, permisoStock: true, permisoCompras: true, permisoClientes: true, permisoPedidos: true, permisoPantallaProduccion: true },
            ]
            await Promise.all(
                basicRoles.map(rol =>
                    prisma.rolEmpleado.upsert({
                        where: { nombre: rol.nombre },
                        update: {},
                        create: rol,
                    })
                )
            )
            const updatedRoles = await prisma.rolEmpleado.findMany({
                orderBy: { nombre: 'asc' },
                include: {
                    _count: { select: { empleados: true } },
                    cajasPermitidas: { include: { caja: { select: { id: true, tipo: true, nombre: true, activo: true, recibeDepositos: true, ubicacionId: true, ubicacion: { select: { nombre: true, activo: true } } } } } },
                },
            })
            return NextResponse.json(updatedRoles)
        }

        return NextResponse.json(roles)
    } catch (error) {
        console.error('Error fetching roles:', error)
        return NextResponse.json({ error: 'Error al obtener roles' }, { status: 500 })
    }
}

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions)
        if ((session?.user as { rol?: string } | undefined)?.rol !== 'ADMIN') {
            return NextResponse.json({ error: 'Sólo ADMIN puede crear tipos de empleado.' }, { status: 403 })
        }
        const entrada = await req.json()
        const data = normalizarRolEmpleado(entrada)
        const cajasPermitidas = normalizarCajasPermitidas(entrada?.cajasPermitidas)
        if (data.limitarCajas && cajasPermitidas.length === 0) {
            throw new RolEmpleadoValidationError('Seleccioná al menos una caja o desactivá la restricción por caja.')
        }
        const cajasValidas = cajasPermitidas.length === 0 ? [] : await prisma.saldoCaja.findMany({
            where: { id: { in: cajasPermitidas }, activo: true, OR: [{ ubicacionId: null }, { ubicacion: { activo: true } }] },
            select: { id: true },
        })
        if (cajasValidas.length !== cajasPermitidas.length) throw new RolEmpleadoValidationError('Una de las cajas seleccionadas no existe o está inactiva.')

        const nuevoRol = await prisma.rolEmpleado.create({
            data: {
                ...data,
                cajasPermitidas: { create: cajasPermitidas.map(cajaId => ({ cajaId })) },
            },
            include: {
                _count: { select: { empleados: true } },
                cajasPermitidas: { include: { caja: { select: { id: true, tipo: true, nombre: true, activo: true, recibeDepositos: true, ubicacionId: true, ubicacion: { select: { nombre: true, activo: true } } } } } },
            },
        })

        return NextResponse.json(nuevoRol)
    } catch (error: unknown) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
            return NextResponse.json({ error: 'Ya existe un rol con ese nombre' }, { status: 400 })
        }
        if (error instanceof RolEmpleadoValidationError) return NextResponse.json({ error: error.message }, { status: 400 })
        console.error('Error creating role:', error)
        return NextResponse.json({ error: 'Error al crear rol' }, { status: 500 })
    }
}
