import { obtenerFuentesPedidosConjunto } from './reportes-pedidos-conjunto'
import { calcularReportePedidosOnline } from '@/lib/reportes/pedidos-online'
import { normalizarReservasCandidatasFiestas } from '@/lib/reportes/reservas-fiestas'

export async function obtenerReservasCandidatasFiestas(anio: number) {
    if (!Number.isInteger(anio) || anio < 2026 || anio > 2100) throw new Error('Año fuera de rango.')
    const { fuentes, actualizado } = await obtenerFuentesPedidosConjunto()
    const online = fuentes.find(x => x.origen === 'Pedidos_online')
    if (!online) throw new Error('La hoja Pedidos_online no está disponible.')
    const reporte = calcularReportePedidosOnline(online.csv, { desde: `${anio}-12-21`, hasta: `${anio}-12-31`, todos: true, auditar: true })
    const normalizado = normalizarReservasCandidatasFiestas(reporte.registros, anio)
    return { ...normalizado, actualizado, fuente: 'Pedidos_online (Google Sheet)', conciliadoConPanelFiestas: false, calidad: { duplicados: reporte.calidad.duplicados, conflictos: reporte.calidad.conflictos, sinFechaEntrega: reporte.calidad.sinFechaEntrega } }
}
