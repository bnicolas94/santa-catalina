import type { FamiliaCapacidad, UnidadCapacidad } from './capacidad-productiva'
import type { ReporteProductividadLaboral } from './productividad-laboral'

export const unidadesSimulacion = ['gutierrez', 'gutierrez_estandar', 'gutierrez_personalizados', 'villa_elisa'] as const
export type UnidadSimulacion = typeof unidadesSimulacion[number]
export type ReferenciaProductividad = 'ponderada' | 'p25' | 'p50' | 'p75' | 'p90' | 'alta_demanda' | 'sostenida' | 'manual'
export type FamiliaSimulacion = Exclude<FamiliaCapacidad, 'Otros o no clasificados'>
export const familiasSimulacion: FamiliaSimulacion[] = ['48 Jamón y Queso', '24 Jamón y Queso', '48 Clásicos', '48 Especiales', 'Elegidos comunes', 'Personalizados', 'Premium']
export const familiasPermitidas: Record<UnidadSimulacion, FamiliaSimulacion[]> = {
    gutierrez: familiasSimulacion,
    gutierrez_estandar: familiasSimulacion.slice(0, 4),
    gutierrez_personalizados: familiasSimulacion.slice(4),
    villa_elisa: familiasSimulacion,
}
export type FactorEsfuerzo = { valor: number; validado: boolean; justificacion?: string }
export type JornadaSimulada = { empleados: number; horasNormales: number; horasExtras: number; factorRendimiento: number; personas?: Array<{ horasNormales: number; horasExtras: number }> }
export type RestriccionOperativa = { nombre: string; limitePlanchas: number; validada: boolean }
export type ConfiguracionUnidad = {
    referencia: ReferenciaProductividad; productividadManual: number | null; justificacionManual: string
    empleados: number; horasNormales: number; horasExtras: number; eficienciaExtra: number; margenSeguridad: number
    factores: Record<FamiliaSimulacion, FactorEsfuerzo>; mixProyectado: Partial<Record<FamiliaSimulacion, number>>
    modalidadMix: 'porcentaje' | 'cantidades'; cantidades: Partial<Record<FamiliaSimulacion, { cantidad: number; unidad: 'planchas' | 'paquetes'; presentacion?: number }>>
    restricciones: RestriccionOperativa[]; jornadas: JornadaSimulada[]; factorHistoricoManual: number | null; justificacionFactorHistorico: string
}
export type EscenarioCapacidad = { version: 1; nombre: string; desde: string; hasta: string; modoGutierrez: 'integrado' | 'separado'; unidades: Record<UnidadSimulacion, ConfiguracionUnidad>; restriccionesCompartidas: RestriccionOperativa[] }
export type FuentesProyeccion = { laboral: ReporteProductividadLaboral }
const redondearFisico = (x: number) => Math.floor(x + 1e-9)
const percentil = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a,b) => a-b), pos = (s.length-1)*p, i = Math.floor(pos); return s[i] + (s[Math.ceil(pos)]-s[i])*(pos-i) }
const suma = (xs: number[]) => xs.reduce((a,b) => a+b, 0)
const unidadMix = (u: UnidadSimulacion, x: UnidadCapacidad) => u === 'gutierrez' ? x !== 'villa_elisa' : u === x

export function escenarioInicial(nombre: 'Conservador' | 'Moderado' | 'Optimista' = 'Moderado', desde = '2026-09-01', hasta = '2026-11-30'): EscenarioCapacidad {
    const ajuste = nombre === 'Conservador' ? { referencia: 'p25' as const, eficiencia: .5, margen: .2 } : nombre === 'Optimista' ? { referencia: 'p75' as const, eficiencia: 1, margen: .1 } : { referencia: 'p50' as const, eficiencia: .75, margen: .15 }
    const crear = (empleados: number): ConfiguracionUnidad => ({ referencia: ajuste.referencia, productividadManual: null, justificacionManual: '', empleados, horasNormales: 8, horasExtras: 4,
        eficienciaExtra: ajuste.eficiencia, margenSeguridad: ajuste.margen, factores: Object.fromEntries(familiasSimulacion.map(f => [f, { valor: f === 'Premium' ? 1.5 : 1, validado: f !== 'Premium' }])) as ConfiguracionUnidad['factores'],
        mixProyectado: {}, modalidadMix: 'porcentaje', cantidades: {}, restricciones: [], jornadas: [], factorHistoricoManual: null, justificacionFactorHistorico: '' })
    return { version: 1, nombre, desde, hasta, modoGutierrez: 'integrado', unidades: { gutierrez: crear(10), gutierrez_estandar: crear(7), gutierrez_personalizados: crear(3), villa_elisa: crear(5) }, restriccionesCompartidas: [] }
}

export function validarEscenario(e: EscenarioCapacidad) {
    if (e.version !== 1 || !e.nombre.trim() || e.nombre.length > 100 || !/^\d{4}-\d{2}-\d{2}$/.test(e.desde) || !/^\d{4}-\d{2}-\d{2}$/.test(e.hasta) || e.hasta < e.desde) throw new Error('Nombre o período histórico inválido.')
    if (!['integrado', 'separado'].includes(e.modoGutierrez)) throw new Error('Modo Gutiérrez inválido.')
    const numero = (n: number, min: number, max: number, campo: string) => { if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${campo} fuera de rango.`) }
    for (const u of unidadesSimulacion) {
        const c = e.unidades[u]
        if (!c || !['ponderada','p25','p50','p75','p90','alta_demanda','sostenida','manual'].includes(c.referencia)) throw new Error(`Referencia inválida para ${u}.`)
        numero(c.empleados, 0, 200, 'Dotación'); if (!Number.isInteger(c.empleados)) throw new Error('La dotación debe ser entera.')
        numero(c.horasNormales, 0, 16, 'Horas normales'); numero(c.horasExtras, 0, 8, 'Horas extras')
        if (c.horasNormales + c.horasExtras > 16) throw new Error('La jornada no puede superar 16 horas en la simulación.')
        numero(c.eficienciaExtra, 0, 1, 'Eficiencia extra'); numero(c.margenSeguridad, 0, .9, 'Margen')
        if (c.referencia === 'manual' && (!(c.productividadManual && c.productividadManual > 0) || !c.justificacionManual.trim())) throw new Error('La productividad manual requiere valor positivo y justificación.')
        if (c.factorHistoricoManual !== null) { numero(c.factorHistoricoManual, .1, 10, 'Factor histórico'); if (!c.justificacionFactorHistorico.trim()) throw new Error('Justificá el factor histórico manual.') }
        for (const f of familiasSimulacion) { const factor = c.factores[f]; if (!factor) throw new Error(`Falta el factor de ${f}.`); numero(factor.valor, .1, 10, `Factor de ${f}`); if (factor.validado && factor.valor !== 1 && !factor.justificacion?.trim()) throw new Error(`Justificá el factor validado de ${f}.`) }
        for (const [f, p] of Object.entries(c.mixProyectado)) { if (!familiasPermitidas[u].includes(f as FamiliaSimulacion) && p) throw new Error(`La familia ${f} no corresponde a ${u}.`); numero(p ?? 0, 0, 100, 'Participación') }
        if (Object.values(c.mixProyectado).some(x => x !== undefined) && Math.abs(suma(Object.values(c.mixProyectado).map(x => x ?? 0)) - 100) > 1e-6) throw new Error(`El mix de ${u} debe sumar 100 %.`)
        for (const [f, x] of Object.entries(c.cantidades)) if (x) { if (!familiasPermitidas[u].includes(f as FamiliaSimulacion)) throw new Error(`La familia ${f} no corresponde a ${u}.`); numero(x.cantidad, 0, 1e7, 'Cantidad'); if (!['planchas','paquetes'].includes(x.unidad)) throw new Error('Unidad de cantidad inválida.'); if (x.unidad === 'paquetes' && !f.startsWith('48 ') && !f.startsWith('24 ') && ![8,16,24,32,40,48,96,144].includes(x.presentacion ?? NaN)) throw new Error(`Indicá una presentación válida para ${f}.`) }
        for (const j of c.jornadas) { numero(j.empleados, 0, 200, 'Dotación diaria'); if (!Number.isInteger(j.empleados)) throw new Error('La dotación diaria debe ser entera.'); numero(j.horasNormales, 0, 16, 'Horas normales diarias'); numero(j.horasExtras, 0, 8, 'Horas extras diarias'); numero(j.factorRendimiento, 0, 2, 'Factor diario'); if (j.horasNormales+j.horasExtras > 16) throw new Error('Jornada diaria superior a 16 horas.'); if (j.personas) { if (j.personas.length !== j.empleados) throw new Error('La dotación diaria y el detalle por persona no coinciden.'); for (const p of j.personas) { numero(p.horasNormales, 0, 16, 'Horas individuales'); numero(p.horasExtras, 0, 8, 'Extras individuales'); if (p.horasNormales+p.horasExtras > 16) throw new Error('Jornada individual superior a 16 horas.') } } }
        if (c.jornadas.length > 28) throw new Error('Máximo 28 jornadas por escenario.')
        for (const r of c.restricciones) { if (!r.nombre.trim()) throw new Error('La restricción requiere nombre.'); numero(r.limitePlanchas, 0, 1e8, 'Límite operativo') }
    }
    for (const r of e.restriccionesCompartidas) { if (!r.nombre.trim()) throw new Error('La restricción compartida requiere nombre.'); numero(r.limitePlanchas, 0, 1e8, 'Límite compartido') }
}

export function referenciaHistorica(u: UnidadSimulacion, referencia: ReferenciaProductividad, fuentes: FuentesProyeccion) {
    if (u === 'gutierrez_estandar' || u === 'gutierrez_personalizados' || referencia === 'manual') return { valor: null as number | null, observaciones: 0, cobertura: 0, origen: 'No medido por equipo' }
    const s = fuentes.laboral.resumen.find(x => x.clave === u)
    const semanas = fuentes.laboral.semanal.filter(x => x.clave === u && x.productividad !== null && !x.parcial)
    const valores = semanas.map(x => x.productividad!)
    const p: Record<string, number> = { p25: .25, p50: .5, p75: .75, p90: .9 }
    const valor = referencia === 'ponderada' ? (() => { const h = suma(semanas.map(x => x.horasComparables)); return h > 0 ? suma(semanas.map(x => x.planchasComparables))/h : s?.productividad ?? null })() : referencia in p ? percentil(valores, p[referencia]) : referencia === 'alta_demanda'
        ? (() => { const alta = [...semanas].sort((a,b) => b.planchasComparables-a.planchasComparables).slice(0, Math.max(1, Math.ceil(semanas.length/4))); const h = suma(alta.map(x => x.horasComparables)); return h > 0 ? suma(alta.map(x => x.planchasComparables))/h : null })()
        : mejorSostenido(u, fuentes.laboral, 3)?.productividad ?? null
    return { valor: s?.dotacionValidada ? valor : null, observaciones: referencia === 'ponderada' ? s?.observacionesValidas ?? 0 : semanas.length, cobertura: referencia === 'ponderada' ? s?.cobertura ?? 0 : fuentes.laboral.semanal.filter(x => x.clave === u && !x.parcial).length ? semanas.length/fuentes.laboral.semanal.filter(x => x.clave === u && !x.parcial).length : 0, origen: u === 'villa_elisa' ? 'Ventas entregadas; referencia indirecta semanal' : 'Lotes y ventas; referencia mixta semanal' }
}

export function mejorSostenido(u: 'gutierrez' | 'villa_elisa', laboral: ReporteProductividadLaboral, dias: 3 | 4 | 5) {
    const filas = laboral.dias.filter(x => x.unidad === u).sort((a,b) => a.fecha.localeCompare(b.fecha))
    const periodos = filas.flatMap((f,i) => { const tramo = filas.slice(i,i+dias); if (tramo.length !== dias || !tramo.every((x,j) => x.comparable && (!j || Date.parse(x.fecha)-Date.parse(tramo[j-1].fecha) === 86_400_000))) return []; const horas = suma(tramo.map(x => x.horas)); return horas > 0 ? [{ desde: f.fecha, hasta: tramo.at(-1)!.fecha, dias, horas, planchas: suma(tramo.map(x => x.planchas ?? 0)), productividad: suma(tramo.map(x => x.planchas ?? 0))/horas, fuente: u === 'villa_elisa' ? 'estimación de demanda atendida' : 'volumen mixto' }] : [] })
    return periodos.sort((a,b) => b.productividad-a.productividad)[0] ?? null
}

function mixHistorico(u: UnidadSimulacion, referencia: ReferenciaProductividad, fuentes: FuentesProyeccion, factores: ConfiguracionUnidad['factores']) {
    const todas = fuentes.laboral.semanal.filter(s => s.clave === u && s.productividad !== null && !s.parcial)
    const semanas = referencia === 'alta_demanda' ? [...todas].sort((a,b) => b.planchasComparables-a.planchasComparables).slice(0, Math.max(1, Math.ceil(todas.length/4))) : todas
    const sostenido = referencia === 'sostenida' && (u === 'gutierrez' || u === 'villa_elisa') ? mejorSostenido(u, fuentes.laboral, 3) : null
    const fechas = new Set(sostenido ? fuentes.laboral.dias.filter(d => d.unidad === u && d.fecha >= sostenido.desde && d.fecha <= sostenido.hasta).map(d => d.fecha)
        : semanas.length ? fuentes.laboral.dias.filter(d => semanas.some(s => d.fecha >= s.desde && d.fecha <= s.hasta) && d.unidad === u).map(d => d.fecha)
            : fuentes.laboral.dias.filter(d => d.unidad === u && d.comparable).map(d => d.fecha))
    const filas = fuentes.laboral.mixDiario.filter(x => fechas.has(x.fecha) && unidadMix(u, x.unidad))
    const total = suma(filas.map(x => x.planchas))
    const desconocidas = suma(filas.filter(x => x.familia === 'Otros o no clasificados').map(x => x.planchas))
    const volumenComparable = sostenido ? sostenido.planchas : semanas.length ? suma(semanas.map(s => s.planchasComparables)) : suma(fuentes.laboral.dias.filter(d => d.unidad === u && d.comparable).map(d => d.planchas ?? 0))
    if (!total || desconocidas || Math.abs(total-volumenComparable) > 1e-6) return { factor: null as number | null, cobertura: total && volumenComparable ? (total-desconocidas)/volumenComparable : 0, participacion: {} as Partial<Record<FamiliaSimulacion, number>>, motivo: 'Mix comparable incompleto o con productos no clasificados.' }
    const participacion = Object.fromEntries(familiasSimulacion.map(f => [f, suma(filas.filter(x => x.familia === f).map(x => x.planchas))/total*100])) as Record<FamiliaSimulacion, number>
    return { factor: suma(familiasSimulacion.map(f => participacion[f]/100*factores[f].valor)), cobertura: 1, participacion, motivo: '' }
}

export function calcularProyeccion(e: EscenarioCapacidad, fuentes: FuentesProyeccion) {
    validarEscenario(e)
    const activas: UnidadSimulacion[] = e.modoGutierrez === 'integrado' ? ['gutierrez','villa_elisa'] : ['gutierrez_estandar','gutierrez_personalizados','villa_elisa']
    const advertencias: string[] = []
    const resultados = activas.map(unidad => {
        const c = e.unidades[unidad]
        const hist = referenciaHistorica(unidad, c.referencia, fuentes)
        const productividad = c.referencia === 'manual' ? c.productividadManual : hist.valor
        const mix = mixHistorico(unidad, c.referencia, fuentes, c.factores)
        const factorHistorico = mix.factor ?? c.factorHistoricoManual
        const proyectado = Object.values(c.mixProyectado).length ? c.mixProyectado : mix.participacion
        const factorProyectado = Math.abs(suma(Object.values(proyectado).map(x => x ?? 0))-100) < 1e-6 ? suma(familiasSimulacion.map(f => (proyectado[f] ?? 0)/100*c.factores[f].valor)) : null
        const factorComplejidad = factorHistorico && factorProyectado ? factorHistorico/factorProyectado : null
        const dotacionReferencia = unidad === 'villa_elisa' ? 5 : unidad === 'gutierrez' ? 10 : unidad === 'gutierrez_estandar' ? 7 : 3
        const jornadas = c.jornadas.length ? c.jornadas : [{ empleados: c.empleados, horasNormales: c.horasNormales, horasExtras: c.horasExtras, factorRendimiento: 1 }]
        const porDia = jornadas.map((j, indice) => { const normales = j.personas ? suma(j.personas.map(p => p.horasNormales)) : j.empleados*j.horasNormales; const extras = j.personas ? suma(j.personas.map(p => p.horasExtras)) : j.empleados*j.horasExtras
            const horasEquivalentes = (normales + extras*c.eficienciaExtra)*j.factorRendimiento
            const teorica = productividad === null ? null : productividad*horasEquivalentes
            const ajustada = teorica === null || factorComplejidad === null ? null : teorica*factorComplejidad
            const limites = c.restricciones.filter(r => r.validada)
            const limitante = ajustada === null ? null : limites.filter(r => r.limitePlanchas < ajustada).sort((a,b) => a.limitePlanchas-b.limitePlanchas)[0] ?? null
            const operativa = ajustada === null || j.empleados > dotacionReferencia*2 ? null : Math.min(ajustada, limitante?.limitePlanchas ?? ajustada)
            return { jornada: indice+1, empleados: j.empleados, normales, extras, horasEquivalentes, teorica, ajustada, operativa, limitante: limitante?.nombre ?? null, reserva: operativa === null ? null : operativa*c.margenSeguridad, comprometible: operativa === null ? null : redondearFisico(operativa*(1-c.margenSeguridad)) } })
        const base8 = productividad === null || factorComplejidad === null ? null : productividad*c.empleados*8*factorComplejidad
        const total = (campo: 'teorica'|'ajustada'|'operativa'|'comprometible'|'normales'|'extras'|'horasEquivalentes'|'reserva') => porDia.some(d => d[campo] === null) ? null : suma(porDia.map(d => d[campo] ?? 0))
        if (productividad === null) advertencias.push(`${unidad}: productividad histórica no disponible; se requiere una referencia manual justificada.`)
        if (factorComplejidad === null) advertencias.push(`${unidad}: el ajuste por mix no está disponible; completar mix comparable o justificar un factor histórico manual.`)
        if (c.empleados > dotacionReferencia*1.25 || c.jornadas.some(j => j.empleados > dotacionReferencia*1.25)) advertencias.push(`${unidad}: dotación superior a la referencia inicial; verificar espacio, equipamiento y mise en place.`)
        if (jornadas.some(j => j.empleados > dotacionReferencia*2)) advertencias.push(`${unidad}: más del doble de la dotación inicial; capacidad operativa y comprometible no disponibles sin evidencia física adicional.`)
        if (c.horasNormales+c.horasExtras > 12) advertencias.push(`${unidad}: jornada superior a las 12 horas previstas.`)
        if (c.referencia !== 'manual' && hist.observaciones < 4) advertencias.push(`${unidad}: menos de cuatro observaciones históricas para la referencia elegida; interpretar la proyección con cautela.`)
        if (c.jornadas.some(j => j.factorRendimiento > 1)) advertencias.push(`${unidad}: se supuso un aumento diario de rendimiento sin evidencia histórica automática.`)
        if (unidad === 'gutierrez' || unidad === 'villa_elisa') { const mejor = mejorSostenido(unidad, fuentes.laboral, 3); if (mejor && porDia.some(j => j.teorica !== null && j.horasEquivalentes > 0 && j.teorica/j.horasEquivalentes > mejor.productividad*1.25)) advertencias.push(`${unidad}: el ritmo proyectado supera más de 25 % al mejor tramo comparable de tres días.`) }
        if (c.factores.Premium.valor !== 1 && !c.factores.Premium.validado && (proyectado.Premium ?? 0) > 0) advertencias.push(`${unidad}: factor premium hipotético pendiente de validación.`)
        if (!c.restricciones.some(r => r.validada)) advertencias.push(`${unidad}: sin límite físico validado; el resultado depende del modelo laboral.`)
        const planchasCantidad = (f: FamiliaSimulacion) => { const x = c.cantidades[f]; return x ? x.cantidad*(x.unidad === 'planchas' ? 1 : (f === '24 Jamón y Queso' ? 24 : f.startsWith('48 ') ? 48 : x.presentacion!)/8) : 0 }
        const demanda = c.modalidadMix === 'cantidades' ? suma(familiasSimulacion.map(planchasCantidad)) : null
        const cargaEquivalente = c.modalidadMix === 'cantidades' ? suma(familiasSimulacion.map(f => planchasCantidad(f)*c.factores[f].valor)) : null
        const operativa = total('operativa'), comprometible = total('comprometible')
        return { unidad, fuente: c.referencia === 'manual' ? 'Manual validada por ADMIN' : hist.origen, referencia: c.referencia, productividad, observaciones: hist.observaciones, cobertura: hist.cobertura, volumenObservado: fuentes.laboral.resumen.find(x => x.clave === unidad)?.planchas ?? null,
            factorHistorico, factorProyectado, factorComplejidad, mixHistorico: mix.participacion, mixProyectado: proyectado, mixCobertura: mix.cobertura, teorica: total('teorica'), ajustada: total('ajustada'), operativa, comprometible,
            normales: total('normales'), extras: total('extras'), horasEquivalentes: total('horasEquivalentes'), reserva: total('reserva'), habitual8: base8, jornadas: porDia,
            demanda, cargaEquivalente, ocupacion: demanda !== null && comprometible !== null && comprometible > 0 ? demanda/comprometible : null, restante: demanda !== null && comprometible !== null ? Math.max(0, comprometible-demanda) : null, exceso: demanda !== null && comprometible !== null ? Math.max(0, demanda-comprometible) : null,
            horasEquivalentesRequeridas: cargaEquivalente !== null && productividad !== null && factorHistorico ? cargaEquivalente/(productividad*factorHistorico) : null }
    })
    const compartidas = e.restriccionesCompartidas.filter(r => r.validada)
    const sumaComprometible = resultados.every(r => r.comprometible !== null) ? suma(resultados.map(r => r.comprometible!)) : null
    const restriccionCompartida = [...compartidas].sort((a,b) => a.limitePlanchas-b.limitePlanchas)[0] ?? null
    const limiteCompartido = restriccionCompartida?.limitePlanchas ?? null
    const maxMargen = Math.max(...activas.map(u => e.unidades[u].margenSeguridad))
    const limiteCompartidoComprometible = limiteCompartido === null ? null : redondearFisico(limiteCompartido*(1-maxMargen))
    const diasSimulados = Math.max(...resultados.map(r => r.jornadas.length))
    const sumaOperativa = resultados.every(r => r.operativa !== null) ? suma(resultados.map(r => r.operativa!)) : null
    const operativaCompartida = sumaOperativa === null ? null : suma(Array.from({ length: diasSimulados }, (_, i) => { const sumaDia = suma(resultados.map(r => r.jornadas[i]?.operativa ?? 0)); return Math.min(sumaDia, limiteCompartido ?? sumaDia) }))
    const comprometible = sumaComprometible === null ? null : suma(Array.from({ length: diasSimulados }, (_, i) => { const sumaDia = suma(resultados.map(r => r.jornadas[i]?.comprometible ?? 0)); return Math.min(sumaDia, limiteCompartidoComprometible ?? sumaDia) }))
    if (limiteCompartidoComprometible !== null && sumaComprometible !== null && comprometible !== sumaComprometible) advertencias.push(`La restricción compartida «${restriccionCompartida!.nombre}» limita el total por jornada antes del margen; se aplicó el mayor margen de las unidades sin redistribuir carga.`)
    if (e.modoGutierrez === 'separado') advertencias.push('Las productividades de los dos equipos de Gutiérrez son manuales: CAP-002 sólo mide horas de fábrica completa.')
    const gutierrez = resultados.filter(r => r.unidad !== 'villa_elisa')
    return { version: 1 as const, nombre: e.nombre, periodo: { desde: e.desde, hasta: e.hasta }, modoGutierrez: e.modoGutierrez, resultados,
        gutierrez: { teorica: gutierrez.every(r => r.teorica !== null) ? suma(gutierrez.map(r => r.teorica!)) : null, operativa: gutierrez.every(r => r.operativa !== null) ? suma(gutierrez.map(r => r.operativa!)) : null, comprometible: gutierrez.every(r => r.comprometible !== null) ? suma(gutierrez.map(r => r.comprometible!)) : null },
        total: { teorica: resultados.every(r => r.teorica !== null) ? suma(resultados.map(r => r.teorica!)) : null, operativa: operativaCompartida, comprometible, restriccionLimitante: operativaCompartida !== sumaOperativa ? restriccionCompartida?.nombre ?? null : null, sandwiches: comprometible === null ? null : comprometible*8, paquetes48Orientativos: comprometible === null ? null : comprometible/6 }, advertencias }
}

export type ResultadoProyeccion = ReturnType<typeof calcularProyeccion>
