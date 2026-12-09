import { NextResponse } from 'next/server'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { obtenerEstadisticas, resumirOpiniones } from '@/lib/voz-cliente/panel-estadisticas'
import { leerFiltrosVoz } from '@/lib/voz-cliente/panel-filtros'
import { VozClienteError } from '@/lib/voz-cliente/reglas'
import { prisma } from '@/lib/prisma'

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozEstadisticas')
    if (auth.rechazo) return auth.rechazo
    try {
        const params = new URL(request.url).searchParams, f = leerFiltrosVoz(params)
        const agrupacion = params.get('agrupacion') ?? 'dia'
        if (!['dia', 'semana', 'mes'].includes(agrupacion)) throw new VozClienteError('Agrupación inválida.')
        const [datos, sedes] = await Promise.all([obtenerEstadisticas(f, agrupacion as 'dia' | 'semana' | 'mes'),
            prisma.ubicacion.findMany({ where: { tipo: 'LOCAL' }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } })])
        for (const sede of sedes) if (!datos.sucursales.some(s => s.nombre === sede.nombre)) datos.sucursales.push({ nombre: sede.nombre, ...resumirOpiniones([]), problemas: [] })
        return NextResponse.json({ ...datos, sedes }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
