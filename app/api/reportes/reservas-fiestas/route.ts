import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { validarFiltrosReporteReservasFiestas } from '@/lib/reportes/reporte-reservas-fiestas'
import { obtenerReporteReservasFiestas } from '@/lib/services/reporte-reservas-fiestas.service'

export async function GET(request: Request) {
    const sesion = await getServerSession(authOptions)
    if (!sesion) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
    if (!tienePermisoEnSesion(sesion, 'permisoReportes')) return NextResponse.json({ error: 'Sin permiso de Reportes.' }, { status: 403 })
    const params = new URL(request.url).searchParams
    const filtros = { desde: params.get('desde') ?? '2026-12-21', hasta: params.get('hasta') ?? '2026-12-31',
        modalidad: params.get('modalidad') ?? '', ubicacion: params.get('ubicacion') ?? '', estado: params.get('estado') ?? '', tipo: params.get('tipo') ?? '' }
    try { validarFiltrosReporteReservasFiestas(filtros) }
    catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 400 }) }
    try { return NextResponse.json(await obtenerReporteReservasFiestas(filtros), { headers: { 'Cache-Control': 'private, no-store' } }) }
    catch (error) { console.error('Error al consultar reservas de fiestas:', error); return NextResponse.json({ error: 'No se pudo leer Pedidos_online. Revisá la conexión con Google Sheets.' }, { status: 502 }) }
}
