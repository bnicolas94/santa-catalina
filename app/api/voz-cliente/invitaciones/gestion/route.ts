import { NextResponse } from 'next/server'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { gestionInvitaciones } from '@/lib/voz-cliente/gestion-invitaciones'
import { generarCsv } from '@/lib/voz-cliente/panel-exportar'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const p = new URL(request.url).searchParams
        const tipo = p.get('csv')
        if (tipo && !['invitaciones', 'resumen', 'enlaces', 'opiniones', 'sucursales'].includes(tipo)) throw new VozClienteError('Exportación inválida.')
        const d = await gestionInvitaciones(p, !!tipo, request.signal)
        if (!tipo) return NextResponse.json(d, { headers })
        const filas = tipo === 'invitaciones' ? d.filas : tipo === 'enlaces' ? d.enlaces : tipo === 'opiniones' ? d.agrupadas : tipo === 'sucursales' ? d.comparacion : [
            ...Object.entries(d.resumen).map(([metrica, valor]) => ({ metrica, valor: valor ?? 'N/D',
                definicion: metrica === 'tasaGeneradas' ? 'Respondidas de la cohorte / generadas de la cohorte'
                    : metrica === 'tasaEnviadas' ? 'Respondidas con envío confirmado / con envío confirmado de la cohorte'
                    : /promedio|mediana/i.test(metrica) ? 'Segundos' : 'Cohorte por generación' })),
            ...Object.entries(d.actividad[0] ?? {}).map(([metrica, valor]) => ({ metrica, valor, definicion: 'Actividad global por fecha del evento' })),
        ]
        if (filas.length > 10000) throw new VozClienteError('La exportación supera 10.000 filas. Acotá el período o los filtros.')
        const columnas = Object.keys(filas[0] ?? {}).filter(c => !['totalGrupos', 'totalOpiniones'].includes(c))
        return new Response(generarCsv(columnas, filas.map(f => columnas.map(c => {
            const v = (f as Record<string, unknown>)[c]
            return v instanceof Date ? v.toISOString() : tipo === 'sucursales' && v == null ? 'N/D' : v
        }))), { headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="voz-${tipo}.csv"` } })
    } catch (e) { return errorVoz(e) }
}
