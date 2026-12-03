import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { simularFiestasGuardadas } from '@/lib/services/reportes-planificacion-fiestas'
import type { ConfiguracionFiestas } from '@/lib/reportes/planificacion-fiestas'

export async function POST(request: Request) {
    const sesion = await getServerSession(authOptions)
    if (!sesion) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
    if (!tienePermisoEnSesion(sesion, 'permisoReportes')) return NextResponse.json({ error: 'Sin permiso de Reportes.' }, { status: 403 })
    const autorId = (sesion.user as { id?: string } | undefined)?.id
    if (!autorId) return NextResponse.json({ error: 'Sesión incompleta.' }, { status: 401 })
    try {
        const body = await request.json() as { escenarioId?: string; configuracion?: ConfiguracionFiestas }
        if (!body.escenarioId || !body.configuracion) throw new Error('Falta escenario o configuración.')
        return NextResponse.json(await simularFiestasGuardadas(body.escenarioId, autorId, body.configuracion), { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo simular.' }, { status: 400 }) }
}
