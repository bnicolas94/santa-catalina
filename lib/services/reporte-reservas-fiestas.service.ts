import { obtenerFuentesPedidosConjunto } from './reportes-pedidos-conjunto'
import { calcularReportePedidosOnline } from '@/lib/reportes/pedidos-online'
import { calcularReporteReservasFiestas, type FiltrosReporteReservasFiestas } from '@/lib/reportes/reporte-reservas-fiestas'
import { calcularInsumosSemanalesFiestas, sumarCostos } from '@/lib/reportes/insumos-reservas-fiestas'
import { cargarProductosReceta } from './reportes-consumo-pedidos'

export async function obtenerReporteReservasFiestas(filtros: FiltrosReporteReservasFiestas) {
    const [{ fuentes, actualizado }, productos] = await Promise.all([obtenerFuentesPedidosConjunto(), cargarProductosReceta()])
    const online = fuentes.find(x => x.origen === 'Pedidos_online')
    if (!online) throw new Error('La hoja Pedidos_online no está disponible.')
    const anio = filtros.desde.slice(0, 4)
    const lectura = calcularReportePedidosOnline(online.csv, { desde: `${anio}-12-21`, hasta: `${anio}-12-31`, todos: true, auditar: true })
    const reporte = calcularReporteReservasFiestas(lectura.registros, filtros)
    const insumosSemanales = calcularInsumosSemanalesFiestas(reporte, productos)
    return { ...reporte, insumosSemanales, costoPeriodo: sumarCostos(insumosSemanales), actualizado, fuente: 'Pedidos_online (Google Sheet)', calidad: {
        sinFechaEntrega: lectura.calidad.sinFechaEntrega, duplicados: lectura.calidad.duplicados, conflictos: lectura.calidad.conflictos,
    } }
}
