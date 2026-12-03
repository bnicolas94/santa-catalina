import * as XLSX from 'xlsx'
import type { EscenarioCapacidad, ResultadoProyeccion } from '@/lib/reportes/proyeccion-capacidad'

export function crearLibroProyeccionCapacidad(escenario: EscenarioCapacidad, resultado: ResultadoProyeccion, comparacion: ResultadoProyeccion[] = []) {
    const libro = XLSX.utils.book_new()
    const hoja = (nombre: string, filas: Array<Array<string | number | null>>) => XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), nombre)
    const meta: Array<string | number | null> = ['Escenario', escenario.nombre, 'Desde', escenario.desde, 'Hasta', escenario.hasta, 'Versión', escenario.version]
    hoja('Resumen de capacidad', [meta, ['Generado', new Date().toISOString()], ['Unidad', 'Productividad', 'Normales', 'Extras', 'Teórica', 'Operativa', 'Comprometible'], ...resultado.resultados.map(r => [r.unidad, r.productividad, r.normales, r.extras, r.teorica, r.operativa, r.comprometible]), ['Total', null, null, null, resultado.total.teorica, resultado.total.operativa, resultado.total.comprometible]])
    hoja('Comparación de escenarios', [['Escenario', 'Unidad', 'Teórica', 'Operativa', 'Comprometible'], ...[resultado, ...comparacion].flatMap(x => [...x.resultados.map(r => [x.nombre, r.unidad, r.teorica, r.operativa, r.comprometible] as Array<string | number | null>), [x.nombre, 'Total empresa', x.total.teorica, x.total.operativa, x.total.comprometible]])])
    hoja('Parámetros', [['Unidad', 'Referencia', 'Empleados', 'Horas normales', 'Horas extras', 'Eficiencia extra', 'Margen'], ...resultado.resultados.map(r => { const c = escenario.unidades[r.unidad]; return [r.unidad, c.referencia, c.empleados, c.horasNormales, c.horasExtras, c.eficienciaExtra, c.margenSeguridad] })])
    hoja('Productividad histórica', [['Unidad', 'Fuente', 'Referencia', 'Productividad', 'Observaciones', 'Cobertura'], ...resultado.resultados.map(r => [r.unidad, r.fuente, r.referencia, r.productividad, r.observaciones, r.cobertura])])
    hoja('Composición', [['Unidad', 'Familia', 'Mix histórico %', 'Mix proyectado %', 'Factor'], ...resultado.resultados.flatMap(r => Object.entries(escenario.unidades[r.unidad].factores).map(([f, factor]) => [r.unidad, f, r.mixHistorico[f as keyof typeof r.mixHistorico] ?? null, r.mixProyectado[f as keyof typeof r.mixProyectado] ?? null, factor.valor]))])
    hoja('Factores de esfuerzo', [['Unidad', 'Familia', 'Factor', 'Validado', 'Justificación'], ...resultado.resultados.flatMap(r => Object.entries(escenario.unidades[r.unidad].factores).map(([f, factor]) => [r.unidad, f, factor.valor, factor.validado ? 'Sí' : 'No', factor.justificacion ?? '']))])
    hoja('Resultados por unidad', [['Unidad', 'Factor histórico', 'Factor proyectado', 'Carga equivalente', 'Demanda', 'Ocupación', 'Restante', 'Exceso'], ...resultado.resultados.map(r => [r.unidad, r.factorHistorico, r.factorProyectado, r.cargaEquivalente, r.demanda, r.ocupacion, r.restante, r.exceso])])
    hoja('Jornadas', [['Unidad', 'Jornada', 'Empleados', 'Normales', 'Extras', 'Equivalentes', 'Teórica', 'Operativa', 'Comprometible'], ...resultado.resultados.flatMap(r => r.jornadas.map(j => [r.unidad, j.jornada, j.empleados, j.normales, j.extras, j.horasEquivalentes, j.teorica, j.operativa, j.comprometible]))])
    hoja('Restricciones', [['Unidad', 'Nombre', 'Límite planchas', 'Validada'], ...resultado.resultados.flatMap(r => escenario.unidades[r.unidad].restricciones.map(x => [r.unidad, x.nombre, x.limitePlanchas, x.validada ? 'Sí' : 'No'])), ...escenario.restriccionesCompartidas.map(x => ['Compartida', x.nombre, x.limitePlanchas, x.validada ? 'Sí' : 'No'])])
    hoja('Valores manuales', [['Unidad', 'Productividad manual', 'Justificación', 'Factor histórico manual', 'Justificación del factor'], ...resultado.resultados.map(r => { const c = escenario.unidades[r.unidad]; return [r.unidad, c.productividadManual, c.justificacionManual, c.factorHistoricoManual, c.justificacionFactorHistorico] })])
    hoja('Auditoría', [['Período', `${escenario.desde} a ${escenario.hasta}`], ['Versión', escenario.version], ['Supuesto', 'Las horas extras usan eficiencia configurada, no productividad histórica medida.'], ...resultado.advertencias.map(x => ['Advertencia', x])])
    return libro
}

export function exportarProyeccionCapacidad(escenario: EscenarioCapacidad, resultado: ResultadoProyeccion, comparacion: ResultadoProyeccion[] = []) {
    XLSX.writeFile(crearLibroProyeccionCapacidad(escenario, resultado, comparacion), `capacidad-${escenario.nombre.toLocaleLowerCase('es-AR').replace(/[^a-z0-9]+/g, '-')}.xlsx`)
}
