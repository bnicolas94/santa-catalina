import { filasAcciones, valorMedicion } from '@/lib/voz-cliente/oportunidades-exportar'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { generarCsv } from '@/lib/voz-cliente/panel-exportar'
import { filtrosOportunidad } from '@/lib/voz-cliente/oportunidades-filtros'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

const camposAccion = { id: true, tipo: true, descripcion: true, estado: true, responsableId: true, area: true, fechaLimite: true, ejecutadaAt: true } as const

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozOportunidades'); if (auth.rechazo) return auth.rechazo
    try {
        const params = new URL(request.url).searchParams, tipo = params.get('tipo') ?? 'oportunidades'
        if (!['oportunidades', 'acciones', 'efectividad'].includes(tipo)) throw new VozClienteError('Exportación inválida.')
        const { where } = filtrosOportunidad(params)
        const datos = await prisma.vozOportunidad.findMany({ where, take: 10001, orderBy: { createdAt: 'desc' }, select: {
            id: true, titulo: true, descripcion: true, origen: true, estado: true, prioridad: true, casosDetectados: true,
            createdAt: true, ultimaIncidenciaAt: true, fechaLimite: true, areaResponsable: true, responsableId: true, reincideDeId: true,
            ubicacion: { select: { nombre: true } }, categoria: { select: { nombre: true } },
            acciones: { select: camposAccion }, relacionadas: { select: { id: true, acciones: { select: camposAccion } } },
            evaluaciones: { select: { medicionDisponible: true, resultado: true, anteriorDesde: true, anteriorHasta: true, posteriorDesde: true, posteriorHasta: true,
                opinionesAntes: true, incidenciasAntes: true, opinionesDespues: true, incidenciasDespues: true, tasaAntes: true, tasaDespues: true,
                variacionRelativa: true, variacionPuntos: true, conclusion: true } },
        } })
        if (datos.length > 10000) throw new VozClienteError('La exportación supera 10.000 oportunidades. Acotá los filtros.')
        const csv = tipo === 'acciones' ? generarCsv(['Oportunidad', 'Tipo', 'Acción', 'Estado', 'Responsable ID', 'Área', 'Límite', 'Ejecutada', 'Oportunidad de origen'],
            filasAcciones(datos))
            : tipo === 'efectividad' ? generarCsv(['Oportunidad', 'Resultado', 'Antes desde', 'Antes hasta', 'Opiniones antes', 'Incidencias antes', 'Tasa antes por 100', 'Después desde', 'Después hasta', 'Opiniones después', 'Incidencias después', 'Tasa después por 100', 'Variación relativa %', 'Puntos', 'Conclusión'],
                datos.flatMap(o => o.evaluaciones.map(e => [o.id, e.resultado, e.anteriorDesde, e.anteriorHasta, e.opinionesAntes, valorMedicion(e.medicionDisponible, e.incidenciasAntes), valorMedicion(e.medicionDisponible, e.tasaAntes), e.posteriorDesde, e.posteriorHasta, e.opinionesDespues, valorMedicion(e.medicionDisponible, e.incidenciasDespues), valorMedicion(e.medicionDisponible, e.tasaDespues), valorMedicion(e.medicionDisponible, e.variacionRelativa), valorMedicion(e.medicionDisponible, e.variacionPuntos), e.conclusion])))
                : generarCsv(['ID', 'Título', 'Descripción', 'Origen', 'Estado', 'Prioridad', 'Reseñas', 'Detectada', 'Última incidencia', 'Categoría', 'Sucursal', 'Área', 'Responsable ID', 'Límite', 'Reincide de'],
                    datos.map(o => [o.id, o.titulo, o.descripcion, o.origen, o.estado, o.prioridad, o.casosDetectados, o.createdAt.toISOString(), o.ultimaIncidenciaAt?.toISOString(), o.categoria?.nombre, o.ubicacion?.nombre, o.areaResponsable, o.responsableId, o.fechaLimite, o.reincideDeId]))
        return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="voz-${tipo}.csv"`, 'Cache-Control': 'private, no-store' } })
    } catch (e) { return errorVoz(e) }
}
