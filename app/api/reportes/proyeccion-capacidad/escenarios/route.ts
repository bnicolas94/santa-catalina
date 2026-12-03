import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { eliminarEscenarioCapacidad, guardarEscenarioCapacidad, listarEscenariosCapacidad } from '@/lib/services/reportes-proyeccion-capacidad'
import type { EscenarioCapacidad } from '@/lib/reportes/proyeccion-capacidad'

async function usuario() { const sesion = await getServerSession(authOptions); if (!sesion) return { error: 'Iniciá sesión.', status: 401 } as const; if (!tienePermisoEnSesion(sesion, 'permisoReportes')) return { error: 'Sin permiso de Reportes.', status: 403 } as const; const user = sesion.user as { id?: string; rol?: string } | undefined; return user?.id ? { id: user.id, rol: user.rol ?? '' } : { error: 'Iniciá sesión.', status: 401 } as const }
export async function GET() {
    const sesion = await usuario()
    if ('error' in sesion) return NextResponse.json({ error: sesion.error }, { status: sesion.status })
    return NextResponse.json(await listarEscenariosCapacidad(sesion.id), { headers: { 'Cache-Control': 'private, no-store' } })
}
export async function POST(request: Request) {
    const sesion = await usuario()
    if ('error' in sesion) return NextResponse.json({ error: sesion.error }, { status: sesion.status })
    try { const body = await request.json() as { escenario?: EscenarioCapacidad }; if (!body.escenario) throw new Error('Falta el escenario.'); return NextResponse.json(await guardarEscenarioCapacidad(body.escenario, sesion.id, sesion.rol === 'ADMIN')) }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo guardar.' }, { status: 400 }) }
}
export async function DELETE(request: Request) {
    const sesion = await usuario()
    if ('error' in sesion) return NextResponse.json({ error: sesion.error }, { status: sesion.status })
    try { const body = await request.json() as { id?: string }; if (!body.id) throw new Error('Falta el ID.'); return NextResponse.json(await eliminarEscenarioCapacidad(body.id, sesion.id)) }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo eliminar.' }, { status: 400 }) }
}
