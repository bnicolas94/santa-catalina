import { prisma } from '@/lib/prisma'
import { resumenOperativo } from '@/lib/reportes/gastos-operativos'
import { calcularConsumoPedidos, type ProductoConReceta } from '@/lib/reportes/consumo-pedidos'
import { validarFiltrosPedidosOnline, type ReportePedidosOnline } from '@/lib/reportes/pedidos-online'
import { cargarProductosReceta, resolverUbicacionesSheet } from './reportes-consumo-pedidos'
import { obtenerReportePedidosConjunto } from './reportes-pedidos-conjunto'
import { calcularResultadoConMerma, getMermasPeriodo } from './mermas-costos'

const pesos = (valor: number) => Math.round(valor * 100) / 100

export function resumirGanancia(reporte: ReportePedidosOnline, productos: ProductoConReceta[],
    gastos: number, mermas: number, mermasEstimadas: number) {
    const { resumen: ventas, calidad } = reporte
    const { resumen: costos } = calcularConsumoPedidos(reporte, productos)
    const mercaderia = pesos(costos.costoEstimado)
    const { rentabilidadNeta } = calcularResultadoConMerma(ventas.ingresoEsperado - mercaderia,
        pesos(gastos), pesos(mermas), false)
    const sinPrecio = ventas.entregados - ventas.conPrecio
    const sinPaquetes = ventas.entregados - ventas.conPaquetes
    const parcial = Boolean(sinPrecio || sinPaquetes || costos.paquetesSinCosto || calidad.duplicados || calidad.conflictos)
    return {
        actualizado: reporte.actualizado, entregados: ventas.entregados, ventas: ventas.ingresoEsperado,
        mercaderia, gastos: pesos(gastos), mermas: pesos(mermas), mermasEstimadas,
        resultado: pesos(rentabilidadNeta), parcial, sinPrecio, sinPaquetes,
        sinCosto: costos.paquetesSinCosto, valorados: costos.paquetesValorados,
        duplicados: calidad.duplicados, conflictos: calidad.conflictos, sinFecha: calidad.sinFechaEntrega,
    }
}

export type Ganancia = Awaited<ReturnType<typeof obtenerGanancia>>

export async function obtenerGanancia(desde: string, hasta: string, ubicacionId?: string) {
    const { inicio, fin } = validarFiltrosPedidosOnline({ desde, hasta })
    const ubicaciones = await resolverUbicacionesSheet(ubicacionId)
    // Los gastos cargados como YYYY-MM-DD se guardan a medianoche UTC.
    const [reporte, productos, gastos, mermas, categorias] = await Promise.all([
        obtenerReportePedidosConjunto({ desde, hasta, ubicaciones, estado: 'entregado' }),
        cargarProductosReceta(),
        prisma.gastoOperativo.groupBy({
            by: ['categoriaId'],
            where: {
                ubicacionId,
                AND: [
                    { OR: [{ fecha: new Date(desde) }, {
                        fecha: { gte: inicio, lt: fin, not: new Date(fin.toISOString().slice(0, 10)) },
                    }] },
                    { OR: [{ compraId: null, movimientosStock: { none: {} } }, { tipoRegistro: 'concepto_compra' }] },
                ],
            },
            _sum: { monto: true },
            _count: true,
        }),
        getMermasPeriodo(inicio, new Date(fin.getTime() - 1), ubicacionId),
        prisma.categoriaGasto.findMany({
            select: { id: true, nombre: true, esOperativo: true, activo: true },
            orderBy: { nombre: 'asc' },
        }),
    ])
    const porCategoria = new Map(gastos.map(g => [g.categoriaId, g]))
    const detalle = categorias.map(c => {
        const g = porCategoria.get(c.id)
        return { ...c, monto: g?._sum.monto ?? 0, cantidad: g?._count ?? 0 }
    }).sort((a, b) => b.monto - a.monto)
    return {
        ...resumirGanancia(reporte, productos, resumenOperativo(detalle).gastos, mermas.resumen.costoTotal, mermas.resumen.estimados),
        categorias: detalle,
    }
}
