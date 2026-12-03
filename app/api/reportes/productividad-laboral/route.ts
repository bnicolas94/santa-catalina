import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { obtenerProductividadLaboral } from '@/lib/services/reportes-productividad-laboral'
import type { FiltrosCapacidad } from '@/lib/reportes/capacidad-productiva'

export async function GET(request: Request) {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
    if (!tienePermisoEnSesion(session, 'permisoReportes')) return NextResponse.json({ error: 'Sin permiso de Reportes.' }, { status: 403 })
    const params = new URL(request.url).searchParams
    const filtros = Object.fromEntries(['desde', 'hasta', 'unidad', 'fabrica', 'familia', 'origen'].map(k => [k, params.get(k) ?? ''])) as FiltrosCapacidad
    const detalle = params.get('detalle') === '1'
    if (detalle && !tienePermisoEnSesion(session, 'permisoPersonalAsistencia')) return NextResponse.json({ error: 'El detalle requiere permiso de Asistencia.' }, { status: 403 })
    try { return NextResponse.json(await obtenerProductividadLaboral(filtros, detalle), { headers: { 'Cache-Control': 'private, no-store' } }) }
    catch (error) { console.error('Productividad laboral:', error); return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo calcular la productividad.' }, { status: 400 }) }
}
