import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { obtenerEstadisticas } from '@/lib/voz-cliente/panel-estadisticas'
import { generarCsv } from '@/lib/voz-cliente/panel-exportar'
import { leerFiltrosVoz, whereVoz } from '@/lib/voz-cliente/panel-filtros'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const params = new URL(request.url).searchParams, tipos = params.getAll('tipo')
    const tipo = params.get('informe') ?? tipos.at(-1) ?? ''
    const permiso = ['resenas'].includes(tipo) ? 'permisoVozVer' : ['casos_abiertos', 'casos_resueltos'].includes(tipo) ? 'permisoVozCasos' : 'permisoVozEstadisticas'
    const auth = await autorizarVoz(permiso)
    if (auth.rechazo) return auth.rechazo
    try {
        if (!['resenas', 'aspectos', 'sucursales', 'motivos', 'casos_abiertos', 'casos_resueltos'].includes(tipo)) throw new VozClienteError('Exportación inválida.')
        // Las URLs antiguas usan tipo para el informe; las nuevas conservan
        // tipo=LIBRE/VINCULADA y seleccionan el CSV con informe.
        const filtros = new URLSearchParams(params)
        if (!params.has('informe')) {
            filtros.delete('tipo')
            const tipoOpinion = tipos.find(valor => valor === 'LIBRE' || valor === 'VINCULADA')
            if (tipoOpinion) filtros.set('tipo', tipoOpinion)
        }
        const f = leerFiltrosVoz(filtros)
        let csv = ''
        if (tipo === 'resenas' || tipo.startsWith('casos_')) {
            const base = whereVoz(f, false, tipo.startsWith('casos_'))
            const where: Prisma.VozOpinionWhereInput = tipo === 'casos_abiertos' ? { AND: [base, { caso: { is: { estado: { notIn: ['RESUELTA', 'CERRADA_SIN_INTERVENCION'] } } } }] } :
                tipo === 'casos_resueltos' ? { AND: [base, { caso: { is: { estado: 'RESUELTA' } } }] } : base
            const opiniones = await prisma.vozOpinion.findMany({ where, take: 10001, orderBy: { createdAt: 'desc' }, select: {
                id: true, createdAt: true, tipo: true, calificacion: true, comentario: true, modalidad: true, prioridad: true, recompra: true,
                ubicacion: { select: { nombre: true } }, pedidoExterno: { select: { externalId: true, canal: true } },
                categorias: { select: { categoria: { select: { nombre: true } } } },
                caso: { select: { estado: true, prioridad: true, responsableId: true, resueltaAt: true } },
            } })
            if (opiniones.length > 10000) throw new VozClienteError('La exportación supera 10.000 registros. Acotá el período.')
            csv = generarCsv(['ID', 'Fecha', 'Tipo', 'Pedido externo', 'Sucursal', 'Canal', 'Modalidad', 'Estrellas', 'Recompra', 'Motivos', 'Comentario', 'Prioridad', 'Estado caso', 'Responsable ID', 'Resuelta'],
                opiniones.map(o => [o.id, o.createdAt.toISOString(), o.tipo, o.pedidoExterno?.externalId, o.ubicacion?.nombre, o.pedidoExterno?.canal,
                    o.modalidad, o.calificacion, o.recompra, o.categorias.map(c => c.categoria.nombre).join('; '), o.comentario,
                    o.caso?.prioridad ?? o.prioridad, o.caso?.estado, o.caso?.responsableId, o.caso?.resueltaAt?.toISOString()]))
        } else {
            const datos = await obtenerEstadisticas(f, 'dia')
            if (tipo === 'aspectos') csv = generarCsv(['Aspecto', 'Versión', 'Promedio', 'Respuestas válidas', 'Satisfacción %', 'Variación'],
                datos.aspectos.map(a => [a.texto, a.version, a.promedio, a.n, a.satisfaccion, a.variacion]))
            if (tipo === 'sucursales') csv = generarCsv(['Sucursal', 'Opiniones', 'Promedio', 'Satisfacción %', 'Insatisfacción %', 'Recompra sí %', 'Problemas', 'Casos pendientes', 'Casos resueltos'],
                datos.sucursales.map(s => [s.nombre, s.total, s.promedio, s.satisfechos.valor, s.insatisfechos.valor, s.recompra.valor, s.problemas.join('; '), s.casosPendientes, s.casosResueltos.valor]))
            if (tipo === 'motivos') csv = generarCsv(['Motivo', 'Reseñas', '% de reseñas con inconvenientes', '% acumulado de menciones', 'Sucursal más afectada'],
                datos.motivos.map(m => [m.nombre, m.cantidad, m.porcentajeReseñas, m.acumulado, m.sucursal]))
        }
        return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="voz-cliente-${tipo}.csv"`, 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
