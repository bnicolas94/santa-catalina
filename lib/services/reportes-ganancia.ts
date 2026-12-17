import { prisma } from '@/lib/prisma'
import { sumarSueldosGanancia } from '@/lib/reportes/sueldos-ganancia'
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

export async function obtenerGanancia(desde: string, hasta: string, ubicacionId?: string, proyeccion = false) {
    const { inicio, fin } = validarFiltrosPedidosOnline({ desde, hasta })
    const ubicaciones = await resolverUbicacionesSheet(ubicacionId)
    // Los gastos cargados como YYYY-MM-DD se guardan a medianoche UTC.
    const [reporte, productos, gastos, mermas, categorias, liquidaciones] = await Promise.all([
        obtenerReportePedidosConjunto({ desde, hasta, ubicaciones,
            estado: proyeccion ? undefined : 'entregado', proyectarPendientes: proyeccion }),
        cargarProductosReceta(),
        prisma.gastoOperativo.findMany({
            where: {
                ubicacionId,
                movimientosCaja: { none: { liquidacionSueldoId: { not: null } } },
                AND: [
                    { OR: [{ fecha: new Date(desde) }, {
                        fecha: { gte: inicio, lt: fin, not: new Date(fin.toISOString().slice(0, 10)) },
                    }] },
                    { OR: [{ compraId: null, movimientosStock: { none: {} } }, { tipoRegistro: 'concepto_compra' }] },
                ],
            },
            select: { id: true, categoriaId: true, fecha: true, descripcion: true, monto: true,
                ubicacion: { select: { nombre: true } } },
            orderBy: [{ fecha: 'desc' }, { id: 'asc' }],
        }),
        getMermasPeriodo(inicio, new Date(fin.getTime() - 1), ubicacionId),
        prisma.categoriaGasto.findMany({
            select: { id: true, nombre: true, esOperativo: true, activo: true },
            orderBy: { nombre: 'asc' },
        }),
        prisma.liquidacionSueldo.findMany({
            where: { estado: { notIn: ['anulado', 'borrador'] }, ...(ubicacionId ? { empleado: { ubicacionId } } : {}) },
            select: { periodo: true, periodoHasta: true, tipo: true, desglose: true, fechaGeneracion: true,
                totalNeto: true, descuentosPrestamos: true, estado: true },
        }),
    ])
    const porCategoria = new Map<string, typeof gastos>()
    for (const g of gastos) {
        const filas = porCategoria.get(g.categoriaId) ?? []
        filas.push(g)
        porCategoria.set(g.categoriaId, filas)
    }
    const detalle = categorias.map(c => {
        const registros = porCategoria.get(c.id) ?? []
        return { ...c, monto: registros.reduce((s, g) => s + g.monto, 0), cantidad: registros.length,
            registros: registros.map(g => ({
                id: g.id, descripcion: g.descripcion, monto: g.monto, sede: g.ubicacion?.nombre ?? 'Sin sede',
                fecha: g.fecha.toISOString().endsWith('T00:00:00.000Z') ? g.fecha.toISOString().slice(0, 10)
                    : g.fecha.toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }),
            })) }
    }).sort((a, b) => b.monto - a.monto)
    const sueldos = sumarSueldosGanancia(liquidaciones, desde, hasta)
    const resumen = resumirGanancia(reporte, productos, resumenOperativo(detalle).gastos, mermas.resumen.costoTotal, mermas.resumen.estimados)
    const sueldosManuales = detalle.filter(c => c.nombre.trim().toLowerCase() === 'sueldos').reduce((n, c) => n + c.cantidad, 0)
    return {
        ...resumen,
        proyeccion, pedidosProyectados: reporte.resumen.pedidosProyectados,
        entregados: reporte.resumen.entregados - reporte.resumen.pedidosProyectados,
        resultado: pesos(resumen.resultado - sueldos.monto),
        parcial: resumen.parcial || sueldos.estimadas > 0 || sueldosManuales > 0,
        sueldos, sueldosManuales,
        categorias: detalle,
    }
}
