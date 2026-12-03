import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { validarFiltrosCapacidad, type FiltrosCapacidad } from '@/lib/reportes/capacidad-productiva'
import { obtenerCapacidadProductiva } from '@/lib/services/reportes-capacidad-productiva'

export async function GET(request: Request) {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Iniciá sesión para consultar el reporte.' }, { status: 401 })
    if (!tienePermisoEnSesion(session, 'permisoReportes')) return NextResponse.json({ error: 'No tenés permiso para consultar reportes.' }, { status: 403 })
    const params = new URL(request.url).searchParams
    const filtros = Object.fromEntries(['desde', 'hasta', 'unidad', 'fabrica', 'familia', 'origen'].map(clave => [clave, params.get(clave) ?? ''])) as FiltrosCapacidad
    try { validarFiltrosCapacidad(filtros) }
    catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 400 }) }
    try {
        return NextResponse.json(await obtenerCapacidadProductiva(filtros), { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) {
        console.error('Error de fuentes de capacidad productiva:', error)
        return NextResponse.json({ error: 'No se pudieron leer todas las fuentes de producción y pedidos. No hay un consolidado completo disponible.' }, { status: 502 })
    }
}
