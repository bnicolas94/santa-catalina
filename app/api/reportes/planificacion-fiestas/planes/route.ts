import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { guardarPlanificacionFiestas, listarPlanificacionesFiestas, obtenerPlanificacionFiestas } from '@/lib/services/reportes-planificacion-fiestas'
import type { ConfiguracionFiestas } from '@/lib/reportes/planificacion-fiestas'

async function usuario() {
    const sesion = await getServerSession(authOptions)
    if (!sesion) return { error: 'Iniciá sesión.', status: 401 } as const
    if (!tienePermisoEnSesion(sesion, 'permisoReportes')) return { error: 'Sin permiso de Reportes.', status: 403 } as const
    const id = (sesion.user as { id?: string } | undefined)?.id
    return id ? { id } : { error: 'Sesión incompleta.', status: 401 } as const
}

export async function GET(request: Request) {
    const sesion = await usuario()
    if ('error' in sesion) return NextResponse.json({ error: sesion.error }, { status: sesion.status })
    try { const id = new URL(request.url).searchParams.get('id'); return NextResponse.json(id ? await obtenerPlanificacionFiestas(id, sesion.id) : await listarPlanificacionesFiestas(sesion.id), { headers: { 'Cache-Control': 'private, no-store' } }) }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo consultar.' }, { status: 400 }) }
}

export async function POST(request: Request) {
    const sesion = await usuario()
    if ('error' in sesion) return NextResponse.json({ error: sesion.error }, { status: sesion.status })
    try { const body = await request.json() as { escenarioId?: string; configuracion?: ConfiguracionFiestas; campania?: string; motivo?: string }; if (!body.escenarioId || !body.configuracion || !body.campania) throw new Error('Faltan datos del plan.'); return NextResponse.json(await guardarPlanificacionFiestas(body.escenarioId, sesion.id, body.configuracion, body.campania, body.motivo ?? '')) }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo guardar.' }, { status: 400 }) }
}
