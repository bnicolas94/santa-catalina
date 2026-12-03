import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { obtenerReservasCandidatasFiestas } from '@/lib/services/reportes-reservas-fiestas'

export async function GET(request: Request) {
    const sesion = await getServerSession(authOptions)
    if (!sesion) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
    if (!tienePermisoEnSesion(sesion, 'permisoReportes')) return NextResponse.json({ error: 'Sin permiso de Reportes.' }, { status: 403 })
    try { const anio = Number(new URL(request.url).searchParams.get('anio') ?? 2026); return NextResponse.json(await obtenerReservasCandidatasFiestas(anio), { headers: { 'Cache-Control': 'private, no-store' } }) }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudieron consultar reservas.' }, { status: 400 }) }
}
