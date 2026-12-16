import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { NextResponse } from 'next/server'
import { canAccessPath, type AccessToken } from '@/lib/access-control'
import { authOptions } from '@/lib/auth'
import { SedeIncorrecta, leerTransferenciaInput, listarTransferenciasInsumo, registrarTransferenciaInsumo, TransferenciaValidationError } from '@/lib/services/transferencias-insumo'

export async function GET(request: Request) {
    const session = await getServerSession(authOptions)
    const user = session?.user as (AccessToken & { id: string }) | undefined
    if (!user?.id) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    if (!canAccessPath('/api/costos/transferencias', user)) return NextResponse.json({ error: 'Sin acceso a Transferencias' }, { status: 403 })
    try {
        const ubicacionId = new URL(request.url).searchParams.get('ubicacionId') || undefined
        return NextResponse.json(await listarTransferenciasInsumo(user, ubicacionId, canAccessPath('/costos', user)))
    } catch (error) {
        if (error instanceof SedeIncorrecta) return NextResponse.json({ error: 'Sólo podés registrar la parte de tu sede activa' }, { status: 403 })
        console.error('Error al consultar transferencias de insumos:', error)
        return NextResponse.json({ error: 'No se pudieron consultar las transferencias' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    const session = await getServerSession(authOptions)
    const user = session?.user as (AccessToken & { id: string }) | undefined
    if (!user?.id) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    if (!canAccessPath('/api/costos/transferencias', user)) return NextResponse.json({ error: 'Sin acceso a Transferencias' }, { status: 403 })
    try {
        const input = leerTransferenciaInput(await request.json())
        const result = await registrarTransferenciaInsumo(input, user)
        return NextResponse.json(result, { status: 201 })
    } catch (error) {
        if (error instanceof SedeIncorrecta) return NextResponse.json({ error: 'Sólo podés registrar la parte de tu sede activa' }, { status: 403 })
        if (error instanceof TransferenciaValidationError) return NextResponse.json({ error: error.message }, { status: 400 })
        if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) {
            return NextResponse.json({ error: 'El stock cambió durante la transferencia. Actualizá la pantalla y reintentá.' }, { status: 409 })
        }
        console.error('Error al registrar transferencia de insumos:', error)
        return NextResponse.json({ error: 'No se pudo registrar la transferencia' }, { status: 500 })
    }
}
