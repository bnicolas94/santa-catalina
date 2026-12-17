import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getRentabilidadReport } from '@/lib/services/reportes'
import { obtenerGanancia } from '@/lib/services/reportes-ganancia'
import { validarFiltrosPedidosOnline } from '@/lib/reportes/pedidos-online'
import { revalidateTag } from 'next/cache'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'

// GET /api/reportes/rentabilidad
export async function GET(request: Request) {
    try {
        const session = await getServerSession(authOptions)
        if (!session) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
        if (!tienePermisoEnSesion(session, 'permisoReportes')) {
            return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const ubicacionId = searchParams.get('ubicacionId') || undefined
        if (searchParams.get('vista') === 'ganancia') {
            const desde = searchParams.get('desde') ?? ''
            const hasta = searchParams.get('hasta') ?? ''
            try {
                validarFiltrosPedidosOnline({ desde, hasta })
            } catch {
                return NextResponse.json({ error: 'Elegí un rango válido de hasta 366 días.' }, { status: 400 })
            }
            try {
                return NextResponse.json(await obtenerGanancia(desde, hasta, ubicacionId, searchParams.get('proyeccion') === 'true'),
                    { headers: { 'Cache-Control': 'private, no-store' } })
            } catch (error) {
                if (error instanceof Error && error.message.startsWith('Esta sede')) {
                    return NextResponse.json({ error: error.message }, { status: 400 })
                }
                throw error
            }
        }
        const refresh = searchParams.get('refresh') === 'true'

        if (refresh) {
            revalidateTag('reportes', 'default')
        }
        const date = new Date()
        let desdeIso = searchParams.get('desde')
        let hastaIso = searchParams.get('hasta')

        if (!desdeIso || !hastaIso) {
            const mes = parseInt(searchParams.get('mes') || String(date.getMonth() + 1))
            const anio = parseInt(searchParams.get('anio') || String(date.getFullYear()))
            desdeIso = new Date(anio, mes - 1, 1).toISOString()
            hastaIso = new Date(anio, mes, 0, 23, 59, 59, 999).toISOString()
        }

        const todos = searchParams.get('todos') === 'true'
        const data = await getRentabilidadReport(desdeIso, hastaIso, ubicacionId, todos)

        return NextResponse.json(data)

    } catch (error) {
        console.error('Error calculando rentabilidad:', error)
        return NextResponse.json({ error: 'Error calculando reporte' }, { status: 500 })
    }
}
