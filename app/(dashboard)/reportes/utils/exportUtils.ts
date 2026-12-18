import * as XLSX from 'xlsx'
import type { calcularConsumoPedidos } from '@/lib/reportes/consumo-pedidos'
import type { calcularProductMix } from '@/lib/reportes/product-mix'
import type { ReportePedidosOnline } from '@/lib/reportes/pedidos-online'
import type { calcularCostosProduccion } from '@/lib/reportes/costos-produccion'
import type { ReporteProduccion } from '@/lib/reportes/produccion'
import type { ReporteCapacidadProductiva } from '@/lib/reportes/capacidad-productiva'
import type { ReporteProductividadLaboral } from '@/lib/reportes/productividad-laboral'

/**
 * Exporta reportes a Excel con formato profesional.
 * Soporta múltiples secciones del módulo de reportes.
 */
export async function exportReportToExcel(
    data: any,
    tipo: 'economico' | 'produccion' | 'capacidad-productiva' | 'costos-produccion' | 'ventas' | 'costos' | 'pedidos-insumos' | 'desperdicio' | 'performance' | 'caja',
    mes: string,
    anio: string
) {
    const wb = XLSX.utils.book_new()

    switch (tipo) {
        case 'economico':
            exportEconomico(wb, data, mes, anio)
            break
        case 'produccion':
            exportProduccion(wb, data)
            break
        case 'capacidad-productiva':
            exportCapacidadProductiva(wb, data)
            break
        case 'costos-produccion':
            exportCostosProduccion(wb, data)
            break
        case 'ventas':
            exportVentas(wb, data, mes, anio)
            break
        case 'costos':
            exportCostos(wb, data, mes, anio)
            break
        case 'pedidos-insumos':
            exportPedidosInsumos(wb, data)
            break
        case 'desperdicio':
            exportDesperdicio(wb, data, mes, anio)
            break
        case 'performance':
            exportPerformance(wb, data, mes, anio)
            break
        case 'caja':
            exportCaja(wb, data, mes, anio)
            break
    }

    XLSX.writeFile(wb, `Reporte_SantaCatalina_${tipo}_${mes}_${anio}.xlsx`)
}

export function crearLibroProductividadLaboral(data: ReporteProductividadLaboral, capacidad: ReporteCapacidadProductiva) {
    const wb = XLSX.utils.book_new()
    exportCapacidadProductiva(wb, capacidad)
    const seguro = (valor: unknown) => typeof valor === 'string' && /^[\s\u0000-\u001f]*[=+\-@]/.test(valor) ? `'${valor}` : valor ?? ''
    const hoja = (nombre: string, filas: unknown[][]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas.map(f => f.map(seguro))), nombre)
    hoja('Productividad resumen', [
        ['Productividad por hora de presencia del personal productivo', `${data.filtros.desde} a ${data.filtros.hasta}`],
        ['Actualizado', data.actualizado], ['Criterio', data.aclaracion],
        ['Fábrica', 'Origen', 'Planchas visibles', 'Planchas comparables', 'Horas visibles', 'Horas comparables', 'Normales', 'Extras', 'Productividad ponderada', 'Cobertura'],
        ...data.resumen.map(r => [r.nombre, r.origen, r.planchas, r.planchasComparables, r.horas, r.horasComparables, r.normales, r.extras, r.productividad, r.cobertura]),
    ])
    hoja('Productividad diaria', [['Fecha', 'Fábrica', 'Origen', 'Planchas', 'Horas', 'Normales', 'Extras', 'Presentes', 'Asignados', 'Productividad', 'Calidad'],
        ...data.dias.map(d => [d.fecha, d.unidad, d.origen, d.planchas, d.horas, d.normales, d.extras, d.presentes, d.asignados, d.productividad, d.calidad])])
    hoja('Productividad semanal', [['Fábrica', 'Lunes', 'Desde', 'Hasta', 'Parcial', 'Planchas comparables', 'Horas comparables', 'Productividad', 'Cobertura'],
        ...data.semanal.map(s => [s.clave, s.lunes, s.desde, s.hasta, s.parcial ? 'Sí' : 'No', s.planchasComparables, s.horasComparables, s.productividad, s.cobertura])])
    hoja('Períodos móviles', [['Fábrica', 'Días', 'Desde', 'Hasta', 'Planchas comparables', 'Horas comparables', 'Productividad', 'Cobertura'],
        ...data.moviles.map(m => [m.clave, m.ventana, m.desde, m.hasta, m.planchasComparables, m.horasComparables, m.productividad, m.cobertura])])
    hoja('Dotación por fábrica', [['Fecha', 'Fábrica', 'Asignados', 'Presentes', 'Ausentes', 'Incompletos', 'Sin fichadas', 'Horas', 'Programadas verificables', 'Retrospectivas'],
        ...data.dias.map(d => [d.fecha, d.unidad, d.asignados, d.presentes, d.ausentes, d.incompletos, d.sinMarca, d.horas, d.programadas, d.retrospectivas])])
    hoja('Horas-persona', [['Fecha', 'Fábrica', 'Normales', 'Extras', 'Horas totales', 'Productividad conjunta'],
        ...data.dias.map(d => [d.fecha, d.unidad, d.normales, d.extras, d.horas, d.productividad]),
        ['No se puede inferir rendimiento marginal de horas extras.']])
    hoja('Estadísticas laborales', [['Fábrica', 'Ponderada', 'Mediana', 'P25', 'P50', 'P75', 'P90', 'Variabilidad', 'Válidas', 'Excluidas', 'Máximo diario registrado'],
        ...data.estadisticas.map(s => [s.clave, s.ponderada, s.mediana, s.p25, s.p50, s.p75, s.p90, s.variabilidad, s.observacionesValidas, s.observacionesExcluidas, s.maximoDiarioRegistrado]),
        ['Percentiles: interpolación lineal en índice (n−1)p de observaciones diarias válidas.']])
    hoja('Comparación de jornadas', [['Tipo', 'Jornadas', 'Planchas comparables', 'Horas comparables', 'Extras', 'Productividad ponderada'],
        ...data.jornadasTipo.map(j => [j.tipo, j.jornadas, j.planchasComparables, j.horasComparables, j.extras, j.productividad])])
    hoja('Cobertura de datos', [['Fábrica', 'Observaciones comparables', 'Observaciones excluidas', 'Cobertura', 'Planchas comparables', 'Horas comparables'],
        ...data.resumen.map(r => [r.nombre, r.observacionesValidas, r.observacionesExcluidas, r.cobertura, r.planchasComparables, r.horasComparables]),
        ['Asignaciones manuales', data.coberturaHistorica.asignacionesManuales], ['Operarios del legajo', data.coberturaHistorica.operariosLegajo],
        ['Jornadas con fichadas', data.coberturaHistorica.jornadasConFichadas],
        ['Dotación Gutiérrez validada', data.dotacionValidada.gutierrez ? 'Sí' : 'Pendiente'],
        ['Dotación Villa Elisa validada', data.dotacionValidada.villa_elisa ? 'Sí' : 'Pendiente']])
    hoja('Auditoría productividad', [['Fecha', 'Fábrica', 'Clase', 'Tipo', 'Detalle'], ...data.incidencias.map(i => [i.fecha, i.unidad, i.clase, i.tipo, i.detalle])])
    hoja('Metodología laboral', [['Período', `${data.filtros.desde} a ${data.filtros.hasta}`], ['Cobertura histórica', JSON.stringify(data.coberturaHistorica)],
        ['Horas', 'Pares entrada/salida; pausas entre pares excluidas. Hasta 8 horas normales por empleado/día; resto extras operativas.'],
        ['Consolidación', 'Suma de volumen comparable / suma de horas comparables; nunca promedio de ratios.'], ['Ventas', 'Fecha de entrega; desfase posible hasta 72 horas.'],
        ['Incompletos', 'Se excluyen del denominador y se suspende la productividad del equipo/día.'], ['Productividad', data.aclaracion]])
    return wb
}

export function exportProductividadLaboralToExcel(data: ReporteProductividadLaboral, capacidad: ReporteCapacidadProductiva) {
    XLSX.writeFile(crearLibroProductividadLaboral(data, capacidad), `Reporte_SantaCatalina_productividad-laboral_${data.filtros.desde}_${data.filtros.hasta}.xlsx`)
}

function exportCapacidadProductiva(wb: XLSX.WorkBook, data: ReporteCapacidadProductiva) {
    const seguro = (valor: unknown) => typeof valor === 'string' && /^[\s\u0000-\u001f]*[=+\-@]/.test(valor) ? `'${valor}` : valor ?? ''
    const hoja = (nombre: string, filas: unknown[][]) => XLSX.utils.book_append_sheet(wb,
        XLSX.utils.aoa_to_sheet(filas.map(fila => fila.map(seguro))), nombre)
    const meta = [
        ['Período', `${data.filtros.desde} a ${data.filtros.hasta}`], ['Actualizado', data.actualizado],
        ['Filtros', JSON.stringify(data.filtros)], ['Fuentes', data.fuentes.join(', ')], ['Criterio', data.aclaracion],
        ['Cobertura', `${data.completo ? 'Fuentes disponibles' : 'INCOMPLETA: sin pedidos'}; ${data.calidad.diasSinCobertura} días sin cobertura; ${data.calidad.diasParciales} parciales`],
    ]
    hoja('Resumen', [
        ['Capacidad productiva — volumen productivo reconstruido'], ...meta,
        ['Unidad', 'Registrado (planchas)', 'Estimado (planchas)', 'Volumen (planchas)', 'Sándwiches', 'Paquetes equivalentes', 'Días con datos', 'Promedio observado', '% registrado'],
        ...data.resumen.map(r => [r.nombre, r.registrado.planchas, data.completo ? r.estimado.planchas : null,
            data.completo || r.clave === 'gutierrez_estandar' ? r.total.planchas : null,
            data.completo || r.clave === 'gutierrez_estandar' ? r.total.sandwiches : null,
            data.completo || r.clave === 'gutierrez_estandar' ? r.total.paquetes : null,
            r.diasConDatos, data.completo || r.clave === 'gutierrez_estandar' ? r.promedioObservado : null,
            data.completo || r.clave === 'gutierrez_estandar' ? r.porcentajeRegistrado : null]),
        ['24 JQ entregados desde paquetes 48 (no sumar)', '', '', data.completo ? data.referenciaJq24.planchas : null,
            data.completo ? data.referenciaJq24.sandwiches : null, data.completo ? data.referenciaJq24.paquetes : null],
    ])
    hoja('Evolución diaria', [
        ['Fecha', 'Gut. estándar', 'Gut. personalizados', 'Total Gut.', 'Villa Elisa', 'Total empresa', 'Calidad'],
        ...data.dias.map(d => [d.fecha, d.unidades.gutierrez_estandar?.planchas, data.completo ? d.unidades.gutierrez_personalizados?.planchas : null,
            data.completo ? d.gutierrez?.planchas : null, data.completo ? d.unidades.villa_elisa?.planchas : null,
            data.completo ? d.empresa?.planchas : null, data.completo ? d.calidad : 'fuente incompleta']),
    ])
    hoja('Evolución semanal', [
        ['Desde', 'Hasta', 'Semana parcial', 'Registrado', 'Estimado', 'Total planchas', 'Cobertura'],
        ...data.semanal.map(s => [s.desde, s.hasta, s.parcial ? 'Sí' : 'No', s.registrado,
            data.completo ? s.estimado : null, data.completo ? s.planchas : null, data.completo ? s.calidad : 'fuente incompleta']),
    ])
    hoja('Composición productiva', [
        ['Unidad', 'Familia', 'Planchas', 'Sándwiches', 'Paquetes equivalentes'],
        ...data.composicion.map(c => [c.unidad, c.familia, c.planchas, c.sandwiches, c.paquetes]),
        ['Referencia no aditiva', '24 Jamón y Queso armados desde 48', data.completo ? data.referenciaJq24.planchas : null,
            data.completo ? data.referenciaJq24.sandwiches : null, data.completo ? data.referenciaJq24.paquetes : null],
    ])
    hoja('Estadísticas', [
        ...meta, ['Método', 'Percentil lineal con índice (n−1)p sobre días observados; promedios divididos por observaciones disponibles.'],
        ['Indicador', 'Valor'], ...(data.completo ? Object.entries(data.estadisticas).map(([clave, valor]) => [clave, typeof valor === 'object' ? JSON.stringify(valor) : valor]) : [['Estado', 'Suspendidas por fuente de pedidos no disponible']]),
    ])
    hoja('Auditoría de datos', [
        ['Fuente', 'ID', 'Fecha', 'Producto', 'Cantidad', 'Motivo', 'Planchas identificables excluidas'],
        ...data.incidencias.map(i => [i.origen, i.id, i.fecha, i.producto, i.cantidad, i.motivo, i.planchasExcluidas]),
    ])
}

function exportCostosProduccion(wb: XLSX.WorkBook, data: ReturnType<typeof calcularCostosProduccion> & { filtros: { desde: string; hasta: string } }) {
    const r = data.resumen
    const resumen = XLSX.utils.aoa_to_sheet([
        ['Costos de producción', `${data.filtros.desde} a ${data.filtros.hasta}`],
        ['Lotes confirmados', r.lotes], ['Lotes en producción o anulados', r.lotesExcluidos],
        ['Paquetes producidos', r.paquetes], ['Paquetes buenos', r.buenos], ['Paquetes rechazados', r.rechazados],
        ['Costo teórico identificado', r.costoIdentificado], ['Lotes pendientes', r.lotesPendientes],
        ['Cobertura', r.costoCompleto ? 'Completa según fichas cargadas' : 'Parcial'],
        ['Criterio', 'Fecha de producción; paquetes brutos incluidos rechazos; fichas, mermas y precios vigentes.'],
        ['Alcance', 'Estimación, no representa compras, stock físico medido ni egresos de Caja.'],
    ])
    setColumnWidths(resumen, [36, 95])
    XLSX.utils.book_append_sheet(wb, resumen, 'Resumen')
    const paquetes = XLSX.utils.aoa_to_sheet([
        ['Producto', 'Código', 'Presentación', 'Lotes', 'Producidos', 'Buenos', 'Rechazados', 'Costo identificado', 'Cobertura'],
        ...data.porProducto.map(p => [p.producto, p.codigo, p.presentacion, p.lotes, p.paquetes,
            p.buenos, p.rechazados, p.costoIdentificado, p.costoCompleto ? 'Completa' : 'Parcial']),
    ])
    setColumnWidths(paquetes, [35, 16, 17, 12, 14, 14, 14, 22, 18])
    XLSX.utils.book_append_sheet(wb, paquetes, 'Paquetes')
    const insumos = XLSX.utils.aoa_to_sheet([
        ['Insumo', 'Cantidad teórica', 'Unidad', 'Precio actual', 'Costo identificado', 'Precio válido'],
        ...data.porInsumo.map(i => [i.nombre, i.cantidad, i.unidad, i.precioValido ? i.precioUnitario : null,
            i.costoIdentificado, i.precioValido ? 'Sí' : 'No']),
    ])
    setColumnWidths(insumos, [35, 23, 14, 18, 22, 16])
    XLSX.utils.book_append_sheet(wb, insumos, 'Insumos')
    const detalle = XLSX.utils.aoa_to_sheet([
        ['Producto', 'Presentación', 'Paquetes', 'Insumo', 'Cantidad teórica', 'Unidad', 'Costo identificado', 'Cobertura'],
        ...data.porProducto.flatMap(p => p.insumos.map(i => [p.producto, p.presentacion, p.paquetes,
            i.nombre, i.cantidad, i.unidad, i.costoIdentificado, p.costoCompleto ? 'Completa' : 'Parcial'])),
        ...data.porInsumo.map(i => ['TOTAL UTILIZADO', null, null, i.nombre, i.cantidad, i.unidad, i.costoIdentificado, null]),
    ])
    setColumnWidths(detalle, [35, 17, 14, 35, 22, 14, 22, 18])
    XLSX.utils.book_append_sheet(wb, detalle, 'Detalle por paquete')
    const dias = XLSX.utils.aoa_to_sheet([
        ['Fecha de producción', 'Lotes', 'Producidos', 'Rechazados', 'Costo identificado', 'Cobertura'],
        ...data.porDia.map(d => [d.fecha, d.lotes, d.paquetes, d.rechazados,
            d.costoIdentificado, d.costoCompleto ? 'Completa' : 'Parcial']),
    ])
    setColumnWidths(dias, [23, 14, 16, 16, 24, 18])
    XLSX.utils.book_append_sheet(wb, dias, 'Por fecha')
    const pendientes = XLSX.utils.aoa_to_sheet([
        ['Fecha', 'Lote', 'Producto', 'Paquetes', 'Motivos'],
        ...data.pendientes.map(p => [p.fecha, p.loteId, p.producto, p.paquetes, p.motivos.join('; ')]),
    ])
    setColumnWidths(pendientes, [16, 30, 35, 14, 75])
    XLSX.utils.book_append_sheet(wb, pendientes, 'Pendientes')
}

function exportPedidosInsumos(wb: XLSX.WorkBook, data: ReturnType<typeof calcularConsumoPedidos> & { filtros: { desde: string; hasta: string; proyectarPendientes?: boolean }; porSaborElegido: ReportePedidosOnline['porSaborElegido']; productMix: ReturnType<typeof calcularProductMix> }) {
    const r = data.resumen
    const resumen = XLSX.utils.aoa_to_sheet([
        ['Pedidos e insumos', `${data.filtros.desde} a ${data.filtros.hasta}`],
        ['Estados incluidos', data.filtros.proyectarPendientes ? 'Proyección con entregados, pendientes y preparando' : 'Sólo entregados'],
        ['Ingreso esperado', r.ingresoEsperado], ['Paquetes vendidos', r.paquetesVendidos],
        ['Costo teórico valorado', r.costoEstimado], ['Paquetes valorados', r.paquetesValorados],
        ['Paquetes sin costo calculable', r.paquetesSinCosto], ['Ingreso sin costo comparable', r.ingresoSinCosto],
        ['Margen bruto comparable', r.margenComparable],
        ['Personalizados valorados', r.elegidos.paquetesValorados],
        ['Personalizados pendientes', r.elegidos.paquetesSinCosto],
        ['Costo de Personalizados', r.elegidos.costoEstimado],
        ['Planchas de sabor con costo', r.elegidos.planchasConCosto],
        ['Costo identificado de sabores', r.elegidos.costoSaboresIdentificados],
        ['Criterio', 'Recetas y precios actuales de insumos; no equivale a compras, stock consumido real ni cobros.'],
    ])
    setColumnWidths(resumen, [35, 45])
    XLSX.utils.book_append_sheet(wb, resumen, 'Resumen')
    const insumos = XLSX.utils.aoa_to_sheet([
        ['Insumo', 'Cantidad identificable', 'Paquetes completos', 'Sabores pendientes', 'Unidad', 'Costo identificable'],
        ...data.porInsumoIdentificado.map(x => [x.nombre, x.cantidad, x.cantidadCompleta,
            x.cantidadPendiente, x.unidad, x.costoEstimado]),
    ])
    setColumnWidths(insumos, [40, 24, 22, 22, 14, 24])
    XLSX.utils.book_append_sheet(wb, insumos, 'Insumos')
    const insumosPorSabor = XLSX.utils.aoa_to_sheet([
        ['Sabor', 'Insumo', 'Cantidad', 'Unidad', 'Costo estimado'],
        ...data.porSaborInsumo.map(x => [x.sabor, x.insumo, x.cantidad, x.unidad, x.costoEstimado]),
    ])
    setColumnWidths(insumosPorSabor, [28, 40, 18, 14, 22])
    XLSX.utils.book_append_sheet(wb, insumosPorSabor, 'Insumos por sabor')
    const paquetes = XLSX.utils.aoa_to_sheet([
        ['Paquete', 'Presentación', 'Paquetes', 'Con costo', 'Con precio', 'Ingreso atribuido', 'Costo promedio por paquete', 'Costo total', 'Margen comparable', 'Paquetes previos', 'Cobertura'],
        ...data.porTipo.map(x => [x.nombre, x.presentacion, x.paquetes, x.paquetesConCosto, x.paquetesConPrecio, x.ingresoAtribuido,
            x.costoPorPaquete, x.costoEstimado, x.margenComparable, x.paquetesAnteriores, x.motivo ?? 'Completa']),
    ])
    setColumnWidths(paquetes, [35, 16, 14, 14, 14, 20, 25, 18, 20, 18, 40])
    XLSX.utils.book_append_sheet(wb, paquetes, 'Paquetes')
    const sabores = XLSX.utils.aoa_to_sheet([
        ['Sabor elegido', 'Planchas', 'Planchas con costo', 'Costo de insumos del sabor'],
        ...data.porSaborElegido.map(x => {
            const costo = data.porSaborCosto.find(item => item.codigo === x.codigo)
            return [x.nombre, x.planchas, costo?.planchasValoradas ?? 0, costo?.costoEstimado ?? null]
        }),
    ])
    setColumnWidths(sabores, [35, 16, 22, 28])
    XLSX.utils.book_append_sheet(wb, sabores, 'Sabores elegidos')
    const mix = data.productMix
    const matriz = XLSX.utils.aoa_to_sheet([
        ['Producto', 'Presentación', 'Paquetes vendidos', 'Ingreso esperado', 'Pendientes',
            ...mix.totales.map(item => `${item.nombre} (${item.unidad})`)],
        ...mix.filas.map(fila => {
            const insumos = new Map(fila.insumos.map(item => [item.id, item.cantidad]))
            return [fila.nombre, fila.presentacion, fila.paquetes, fila.ingresoAtribuido, fila.faltantes.join('; '),
                ...mix.totales.map(item => insumos.get(item.id) ?? null)]
        }),
        ['TOTAL UTILIZADO', null, mix.paquetes,
            mix.filas.reduce((total, fila) => total + fila.ingresoAtribuido, 0), null,
            ...mix.totales.map(item => item.cantidad)],
    ])
    setColumnWidths(matriz, [35, 16, 20, 20, 50, ...mix.totales.map(() => 22)])
    XLSX.utils.book_append_sheet(wb, matriz, 'Product Mix')
    const detalleMix = XLSX.utils.aoa_to_sheet([
        ['Producto', 'Presentación', 'Paquetes', 'Insumo', 'Cantidad teórica', 'Unidad', 'Costo identificable', 'Pendientes'],
        ...mix.filas.flatMap(fila => fila.insumos.map(item => [fila.nombre, fila.presentacion, fila.paquetes,
            item.nombre, item.cantidad, item.unidad, item.costoIdentificado, fila.faltantes.join('; ')])),
        ...mix.totales.map(item => ['TOTAL UTILIZADO', null, null, item.nombre, item.cantidad, item.unidad, item.costoIdentificado, null]),
    ])
    setColumnWidths(detalleMix, [35, 16, 14, 40, 22, 14, 22, 50])
    XLSX.utils.book_append_sheet(wb, detalleMix, 'Detalle Product Mix')
}

function exportEconomico(wb: XLSX.WorkBook, data: any, mes: string, anio: string) {
    const resumen = [
        ['Reporte Económico — Santa Catalina', `${mes}/${anio}`],
        [''],
        ['Métrica', 'Valor'],
        ['Ingresos Brutos', data.ingresosTotales],
        ['Costo de Mercadería Vendida', data.costoMercaderiaVendida],
        ['Margen de Contribución', data.margenBruto],
        ['Gastos Operativos', data.totalGastos],
        ['Pérdida por Merma', data.perdidaPorMerma || 0],
        ['Impacta en Resultado', data.mermaImpactaResultado ? 'Sí' : 'No — CMV basado en compras'],
        ['EBITDA', data.rentabilidadNeta],
        ['Margen EBITDA (%)', data.margenEbitda?.toFixed(2) + '%'],
        [''],
        ['Desglose de Gastos por Categoría'],
        ['Categoría', 'Monto'],
        ...Object.entries(data.gastosPorCategoria || {}).map(([cat, monto]) => [cat, monto])
    ]
    const ws = XLSX.utils.aoa_to_sheet(resumen)
    setColumnWidths(ws, [40, 20])
    XLSX.utils.book_append_sheet(wb, ws, 'Resumen Económico')
}

function exportProduccion(wb: XLSX.WorkBook, data: ReporteProduccion) {
    // Hoja 1: Resumen
    const resumen = [
        ['Reporte de Producción — Santa Catalina', `${data.desde} al ${data.hasta}`],
        [''],
        ['Métrica', 'Valor'],
        ['Paquetes elaborados', data.globales.totalPaquetes],
        ['Paquetes aptos', data.globales.totalAptos],
        ['Total Planchas', data.globales.totalPlanchas],
        ['Total Sanguchitos', data.globales.totalSanguchitos],
        ['Total Rechazos', data.globales.totalRechazados],
        ['Tasa de rechazo %', data.globales.tasaRechazo],
        ['Total Lotes', data.globales.totalLotes],
        ['Días con producción', data.globales.diasActivos],
        ['Días del período', data.globales.diasPeriodo],
        ['Promedio por día activo', data.globales.promedioPorDiaActivo],
        ['Promedio por lote', data.globales.promedioPorLote],
        ['Productos elaborados', data.globales.productosDistintos],
        ['Día de mayor producción', data.globales.diaPico?.fecha ?? ''],
        ['Paquetes del día pico', data.globales.diaPico?.paquetes ?? 0],
        ['Paquetes período anterior', data.globales.paquetesAnteriores],
        ['Variación de paquetes %', data.globales.variacionPaquetes ?? 'Sin base anterior'],
        ['Lotes con presentación estimada', data.globales.presentacionEstimada],
        ['Lotes con cantidades incoherentes', data.globales.lotesInvalidos],
    ]
    const wsResumen = XLSX.utils.aoa_to_sheet(resumen)
    setColumnWidths(wsResumen, [30, 15])
    XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen')

    // Hoja 2: Desglose
    const desglose = [
        ['Producto', 'Código', 'Paquetes', 'Aptos', 'Planchas', 'Sanguchitos', 'Rechazos', 'Participación %', 'Período anterior', 'Variación %'],
        ...data.desglose.map(p => [p.nombre, p.codigo, p.paquetes, p.aptos, p.planchas, p.sanguchitos,
            p.rechazados, p.participacion, p.paquetesAnteriores, p.variacion ?? 'Sin base anterior'])
    ]
    const wsDesglose = XLSX.utils.aoa_to_sheet(desglose)
    setColumnWidths(wsDesglose, [30, 12, 12, 12, 12, 14, 12, 18, 18, 16])
    XLSX.utils.book_append_sheet(wb, wsDesglose, 'Desglose')

    // Hoja 3: Tendencia
    const tendencia = [
        ['Día o tramo', 'Paquetes', 'Rechazos'],
        ...data.tendencia.map(t => [t.semana, t.paquetes, t.rechazados])
    ]
    const wsTendencia = XLSX.utils.aoa_to_sheet(tendencia)
    XLSX.utils.book_append_sheet(wb, wsTendencia, 'Tendencia')

    const dias = [['Fecha', 'Paquetes', 'Aptos', 'Rechazos', 'Lotes'],
        ...data.porDia.map(d => [d.fecha, d.paquetes, d.aptos, d.rechazados, d.lotes])]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dias), 'Días activos')
}

function exportVentas(wb: XLSX.WorkBook, data: any, mes: string, anio: string) {
    // Hoja 1: KPIs
    const k = data.kpis
    const resumen = [
        ['Reporte de Ventas — Santa Catalina', `${mes}/${anio}`],
        [''],
        ['Métrica', 'Actual', 'Mes Anterior'],
        ['Facturación Total', k.facturacionTotal, k.facturacionAnterior],
        ['Pedidos Entregados', k.pedidoCount, k.pedidoCountAnterior],
        ['Planchas Vendidas', k.planchasTotales, k.planchasAnterior],
        ['Ticket Promedio', k.ticketPromedio, k.ticketPromedioAnterior],
    ]
    const wsResumen = XLSX.utils.aoa_to_sheet(resumen)
    setColumnWidths(wsResumen, [30, 18, 18])
    XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen')

    // Hoja 2: Ranking Productos
    const prods = [
        ['#', 'Producto', 'Código', 'Planchas', 'Paquetes', 'Var. % Paq (MoM)', 'Facturado', '% Participación'],
        ...data.rankingProductos.map((p: any) => [
            p.ranking, p.nombre, p.codigo, p.planchas, p.paquetes,
            p.cambioPct != null ? p.cambioPct.toFixed(1).replace('.', ',') + '%' : '—',
            p.importe,
            (p.participacion || 0).toFixed(1) + '%'
        ])
    ]
    const wsProds = XLSX.utils.aoa_to_sheet(prods)
    setColumnWidths(wsProds, [5, 35, 12, 12, 12, 18, 14, 14])
    XLSX.utils.book_append_sheet(wb, wsProds, 'Productos')

    // Hoja 3: Ranking Clientes
    const clients = [
        ['#', 'Cliente', 'Zona', 'Pedidos', 'Facturado', '% Participación'],
        ...data.rankingClientes.map((c: any) => [
            c.ranking, c.nombre, c.zona, c.pedidos, c.importe,
            (c.participacion || 0).toFixed(1) + '%'
        ])
    ]
    const wsClients = XLSX.utils.aoa_to_sheet(clients)
    setColumnWidths(wsClients, [5, 30, 15, 10, 14, 14])
    XLSX.utils.book_append_sheet(wb, wsClients, 'Clientes')

    // Hoja 4: Tendencia diaria
    if (data.tendenciaDiaria?.length > 0) {
        const daily = [
            ['Fecha', 'Facturación', 'Pedidos', 'Planchas'],
            ...data.tendenciaDiaria.map((d: any) => [d.fecha, d.importe, d.pedidos, d.unidades / 8])
        ]
        const wsDaily = XLSX.utils.aoa_to_sheet(daily)
        setColumnWidths(wsDaily, [14, 14, 10, 12])
        XLSX.utils.book_append_sheet(wb, wsDaily, 'Tendencia Diaria')
    }
}

function exportCostos(wb: XLSX.WorkBook, data: any, mes: string, anio: string) {
    // Hoja 1: KPIs
    const k = data.kpis
    const resumen = [
        ['Reporte de Costos — Santa Catalina', `${mes}/${anio}`],
        [''],
        ['Métrica', 'Actual', 'Mes Anterior'],
        ['Costo Total', k.costoTotal, k.costoTotalAnterior],
        ['Compra Insumos', k.costoInsumosActual, k.costoInsumosAnterior],
        ['Gastos Operativos', k.gastosTotalActual, k.gastosTotalAnterior],
        ['Pérdida por Merma (separada del total basado en compras)', k.costoMermaActual || 0, k.costoMermaAnterior || 0],
        ['Margen Promedio Productos', (k.margenPromedioProductos || 0).toFixed(1) + '%', ''],
    ]
    const wsResumen = XLSX.utils.aoa_to_sheet(resumen)
    setColumnWidths(wsResumen, [30, 18, 18])
    XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen')

    // Hoja 2: Margen por producto
    const prods = [
        ['Producto', 'Costo/u', 'Cant.', 'Precio Vta.', 'Costo Total', 'Margen %'],
        ...data.costoPorProducto.map((p: any) => [
            p.nombre, p.costoUnitario, p.cantidadPresentacion,
            p.precioVenta, p.costoTotal, (p.margenPct || 0).toFixed(1) + '%'
        ])
    ]
    const wsProds = XLSX.utils.aoa_to_sheet(prods)
    setColumnWidths(wsProds, [30, 12, 8, 14, 14, 12])
    XLSX.utils.book_append_sheet(wb, wsProds, 'Margen Productos')

    // Hoja 3: Top insumos
    const insumos = [
        ['Insumo', 'Cantidad', 'Unidad', 'Compras', 'Costo Total'],
        ...data.rankingInsumos.map((i: any) => [i.nombre, i.cantidadComprada, i.unidad, i.compras, i.costoTotal])
    ]
    const wsInsumos = XLSX.utils.aoa_to_sheet(insumos)
    setColumnWidths(wsInsumos, [30, 14, 10, 10, 14])
    XLSX.utils.book_append_sheet(wb, wsInsumos, 'Top Insumos')

    if (data.mermasDetalle?.length > 0) {
        const mermas = [
            ['Fecha', 'Origen', 'Ítem', 'Motivo', 'Ubicación', 'Cantidad', 'Unidad', 'Costo Unitario', 'Pérdida', 'Costo Histórico'],
            ...data.mermasDetalle.map((m: any) => [
                m.fecha, m.origenLabel, m.item, m.motivo, m.ubicacion,
                m.cantidad, m.unidad, m.costoUnitario, m.costoTotal, m.costoHistorico ? 'Sí' : 'Estimado'
            ])
        ]
        const wsMermas = XLSX.utils.aoa_to_sheet(mermas)
        setColumnWidths(wsMermas, [14, 22, 28, 24, 20, 12, 10, 16, 16, 16])
        XLSX.utils.book_append_sheet(wb, wsMermas, 'Mermas')
    }
}

function exportDesperdicio(wb: XLSX.WorkBook, data: any, mes: string, anio: string) {
    const k = data.kpis
    const resumen = [
        ['Reporte de Desperdicio — Santa Catalina', `${mes}/${anio}`],
        [''],
        ['Métrica', 'Valor'],
        ['% Merma Producción', (k.mermaActual || 0).toFixed(1) + '%'],
        ['% Merma Mes Anterior', (k.mermaAnterior || 0).toFixed(1) + '%'],
        ['Rechazos Producción', k.totalRechazadosProduccion],
        ['Rechazos Entrega', k.totalRechazadosEntrega],
        ['Costo Total Desperdicio', k.costoDesperdicioTotal],
        ['Costo Desperdicio Período Anterior', k.costoDesperdicioAnterior || 0],
    ]
    const wsResumen = XLSX.utils.aoa_to_sheet(resumen)
    setColumnWidths(wsResumen, [30, 18])
    XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen')

    if (data.detalleMermas?.length > 0) {
        const detalle = [
            ['Fecha', 'Origen', 'Ítem', 'Motivo', 'Ubicación', 'Cantidad', 'Unidad', 'Costo Unitario', 'Pérdida', 'Costo Histórico'],
            ...data.detalleMermas.map((m: any) => [
                m.fecha, m.origenLabel, m.item, m.motivo, m.ubicacion,
                m.cantidad, m.unidad, m.costoUnitario, m.costoTotal, m.costoHistorico ? 'Sí' : 'Estimado'
            ])
        ]
        const wsDetalle = XLSX.utils.aoa_to_sheet(detalle)
        setColumnWidths(wsDetalle, [14, 22, 28, 24, 20, 12, 10, 16, 16, 16])
        XLSX.utils.book_append_sheet(wb, wsDetalle, 'Detalle Mermas')
    }

    if (data.rankingProductos?.length > 0) {
        const prods = [
            ['Producto', 'Producidos', 'Rechazados', '% Merma', 'Costo Desperdicio', 'Motivos'],
            ...data.rankingProductos.map((p: any) => [
                p.nombre, p.producidos, p.rechazados,
                (p.merma || 0).toFixed(1) + '%', p.costoDesperdicio,
                p.motivos?.join(', ') || ''
            ])
        ]
        const wsProds = XLSX.utils.aoa_to_sheet(prods)
        setColumnWidths(wsProds, [30, 12, 12, 10, 16, 30])
        XLSX.utils.book_append_sheet(wb, wsProds, 'Merma Productos')
    }

    if (data.rechazosEntrega?.length > 0) {
        const entregas = [
            ['Fecha', 'Cliente', 'Zona', 'Uds. Rechazadas', 'Motivo'],
            ...data.rechazosEntrega.map((e: any) => [
                new Date(e.fecha).toLocaleDateString('es-AR'),
                e.cliente, e.zona, e.unidades, e.motivo
            ])
        ]
        const wsEntregas = XLSX.utils.aoa_to_sheet(entregas)
        setColumnWidths(wsEntregas, [12, 30, 15, 14, 30])
        XLSX.utils.book_append_sheet(wb, wsEntregas, 'Rechazos Entrega')
    }
}

function exportPerformance(wb: XLSX.WorkBook, data: any, mes: string, anio: string) {
    const k = data.kpis
    const resumen = [
        ['Reporte de Performance — Santa Catalina', `${mes}/${anio}`],
        [''],
        ['Métrica', 'Valor'],
        ['Total Lotes', k.totalLotes],
        ['Total Paquetes', k.totalPaquetes],
        ['Total Rutas', k.totalRutas],
        ['Total Entregas', k.totalEntregas],
        ['% Cumplimiento Entregas', (k.cumplimientoEntregas || 0).toFixed(1) + '%'],
        ['Km Totales', k.kmTotales],
        ['Km por Entrega', (k.eficienciaKm || 0).toFixed(1)],
    ]
    const wsResumen = XLSX.utils.aoa_to_sheet(resumen)
    setColumnWidths(wsResumen, [30, 18])
    XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen')

    if (data.rankingCoordinadores?.length > 0) {
        const coords = [
            ['Coordinador', 'Lotes', 'Paquetes', 'Rechazos', '% Merma'],
            ...data.rankingCoordinadores.map((c: any) => [
                c.nombre, c.lotes, c.paquetes, c.rechazados, (c.merma || 0).toFixed(1) + '%'
            ])
        ]
        const wsCoords = XLSX.utils.aoa_to_sheet(coords)
        setColumnWidths(wsCoords, [25, 8, 12, 12, 10])
        XLSX.utils.book_append_sheet(wb, wsCoords, 'Coordinadores')
    }

    if (data.rankingChoferes?.length > 0) {
        const choferes = [
            ['Chofer', 'Rutas', 'Entregas', '% Cumplimiento', 'Km', 'Km/Entrega'],
            ...data.rankingChoferes.map((c: any) => [
                c.nombre, c.rutas, c.entregas,
                (c.cumplimiento || 0).toFixed(1) + '%',
                c.km, (c.kmPorEntrega || 0).toFixed(1)
            ])
        ]
        const wsChoferes = XLSX.utils.aoa_to_sheet(choferes)
        setColumnWidths(wsChoferes, [25, 8, 10, 14, 10, 12])
        XLSX.utils.book_append_sheet(wb, wsChoferes, 'Choferes')
    }
}

function exportCaja(wb: XLSX.WorkBook, data: any, mes: string, anio: string) {
    const k = data.kpis
    // Hoja 1: Resumen de Caja
    const resumen = [
        ['Reporte de Flujo de Caja — Santa Catalina', `${mes}/${anio}`],
        [''],
        ['Métrica', 'Efectivo', 'Transferencia', 'Total'],
        ['Ingresos Totales', k.ingresosEfectivo, k.ingresosTransferencia, k.ingresosTotal],
        ['Egresos Totales', k.egresosEfectivo, k.egresosTransferencia, k.egresosTotal],
        ['Flujo Neto', k.flujoNetoEfectivo, k.flujoNetoTransferencia, k.flujoNetoTotal],
    ]
    const wsResumen = XLSX.utils.aoa_to_sheet(resumen)
    setColumnWidths(wsResumen, [25, 15, 15, 15])
    XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen Caja')

    // Hoja 2: Desglose por Concepto
    const conceptosHeaders = ['Concepto', 'Efectivo', 'Transferencia', 'Total']
    const conceptosRows = []
    
    conceptosRows.push(['INGRESOS'])
    data.ingresosDesglose.forEach((c: any) => {
        conceptosRows.push([c.nombre, c.efectivo, c.transferencia, c.total])
    })
    conceptosRows.push([''])
    conceptosRows.push(['EGRESOS'])
    data.egresosDesglose.forEach((c: any) => {
        conceptosRows.push([c.nombre, c.efectivo, c.transferencia, c.total])
    })

    const wsConceptos = XLSX.utils.aoa_to_sheet([conceptosHeaders, ...conceptosRows])
    setColumnWidths(wsConceptos, [30, 15, 15, 15])
    XLSX.utils.book_append_sheet(wb, wsConceptos, 'Conceptos')

    // Hoja 3: Movimientos Detallados
    const movimientos = [
        ['Fecha', 'Tipo', 'Concepto', 'Descripción', 'Caja Origen', 'Medio de Pago', 'Monto'],
        ...data.movimientosDetalle.map((m: any) => [
            new Date(m.fecha).toLocaleDateString('es-AR'),
            m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso',
            m.concepto,
            m.descripcion,
            m.cajaOrigen,
            m.medioPago === 'transferencia' ? 'Transferencia' : 'Efectivo',
            m.monto
        ])
    ]
    const wsMovimientos = XLSX.utils.aoa_to_sheet(movimientos)
    setColumnWidths(wsMovimientos, [12, 10, 25, 45, 15, 15, 12])
    XLSX.utils.book_append_sheet(wb, wsMovimientos, 'Detalle Movimientos')
}

/**
 * Helper para establecer anchos de columna.
 */
function setColumnWidths(ws: XLSX.WorkSheet, widths: number[]) {
    ws['!cols'] = widths.map(w => ({ wch: w }))
}
