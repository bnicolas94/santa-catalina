import { calcularResumenDia, type Marca } from '@/utils/horas'
import { fechaClaveRRHH, sumarDiasRRHH } from '@/lib/rrhh/fechas'
import { resolverHorarioPlanificado, type PlanificacionHorario } from '@/lib/rrhh/horarios'
import { esAusenciaAutomaticaPorFaltaDeFichada, seleccionarInasistenciaPreferida } from '@/lib/rrhh/inasistencias'
import type { ReporteCapacidadProductiva } from './capacidad-productiva'

export type SedeProductiva = 'gutierrez' | 'villa_elisa'
export type DestinoProductivo = SedeProductiva | 'sin_capacidad'
export const sedesProductivas: SedeProductiva[] = ['gutierrez', 'villa_elisa']
export type AsignacionProductiva = { id: string; empleadoId: string; unidad: DestinoProductivo; desde: Date; hasta: Date | null; porcentaje: number; retrospectiva: boolean }
export type EmpleadoProductivo = { id: string; nombre: string; apellido: string | null; rol: string; activo: boolean; fechaIngreso: Date | null; ubicacionId: string | null; sedeLegajo: SedeProductiva | null }
export type FichadaProductiva = { empleadoId: string; fechaHora: Date; tipo: string; origen?: string }
export type InasistenciaProductiva = { empleadoId: string; fecha: Date; tipo: string; motivo?: string | null; observaciones?: string | null }
export type IncidenciaProductividad = { fecha: string; unidad: SedeProductiva | null; empleadoId: string | null; tipo: string; detalle: string; clase: 'dato' | 'operativa' }
type Jornada = { empleadoId: string; fecha: string; minutos: number; estado: 'valida' | 'incompleta'; duplicadas: number; origenes: string[] }
type Fila = { fecha: string; unidad: SedeProductiva; planchas: number | null; bruto: number | null; rechazos: number | null; horas: number; normales: number; extras: number; programadas: number | null; asignados: number; presentes: number; ausentes: number; incompletos: number; sinMarca: number; cobertura: number; comparable: boolean; productividad: number | null; origen: 'mixto' | 'indirecto'; calidad: string; retrospectivas: number }

const fechaAsignacion = (fecha: Date) => fecha.toISOString().slice(0, 10)
const percentil = (datos: number[], p: number) => { if (!datos.length) return null; const v = [...datos].sort((a, b) => a - b); const i = (v.length - 1) * p; return v[Math.floor(i)] + (v[Math.ceil(i)] - v[Math.floor(i)]) * (i - Math.floor(i)) }
const sedeNombre: Record<SedeProductiva, string> = { gutierrez: 'Gutiérrez', villa_elisa: 'Villa Elisa' }

/** Cada par entrada/salida se atribuye a la fecha local de su entrada, incluso si cruza medianoche. */
export function normalizarJornadas(fichadas: FichadaProductiva[]) {
    const porEmpleado = new Map<string, FichadaProductiva[]>()
    for (const f of fichadas) porEmpleado.set(f.empleadoId, [...(porEmpleado.get(f.empleadoId) ?? []), f])
    const jornadas: Jornada[] = []
    for (const [empleadoId, registros] of porEmpleado) {
        registros.sort((a, b) => a.fechaHora.getTime() - b.fechaHora.getTime())
        const grupos = new Map<string, { pares: Marca[]; incompleta: boolean; duplicadas: number; origenes: Set<string> }>()
        const grupo = (fecha: string) => { let g = grupos.get(fecha); if (!g) { g = { pares: [], incompleta: false, duplicadas: 0, origenes: new Set() }; grupos.set(fecha, g) } return g }
        let entrada: FichadaProductiva | null = null
        const vistas = new Set<string>()
        for (const f of registros) {
            const fecha = fechaClaveRRHH(f.fechaHora)
            if (f.tipo !== 'entrada' && f.tipo !== 'salida') continue // Ausencia paga no equivale a presencia.
            const clave = `${f.fechaHora.getTime()}|${f.tipo}`
            if (vistas.has(clave)) { grupo(entrada ? fechaClaveRRHH(entrada.fechaHora) : fecha).duplicadas++; continue }
            vistas.add(clave)
            if (f.tipo === 'entrada') {
                if (entrada) grupo(fechaClaveRRHH(entrada.fechaHora)).incompleta = true
                entrada = f
            } else if (!entrada) grupo(fecha).incompleta = true
            else {
                const inicio = fechaClaveRRHH(entrada.fechaHora)
                const g = grupo(inicio)
                if (f.fechaHora <= entrada.fechaHora || f.fechaHora.getTime() - entrada.fechaHora.getTime() > 20 * 3_600_000) g.incompleta = true
                else { g.pares.push({ fechaHora: entrada.fechaHora, tipo: 'entrada' }, { fechaHora: f.fechaHora, tipo: 'salida' }); g.origenes.add(entrada.origen ?? ''); g.origenes.add(f.origen ?? '') }
                entrada = null
            }
        }
        if (entrada) grupo(fechaClaveRRHH(entrada.fechaHora)).incompleta = true
        for (const [fecha, g] of grupos) {
            const resumen = calcularResumenDia(g.pares, 8, { horarioEntrada: null })
            jornadas.push({ empleadoId, fecha, minutos: Math.round(resumen.horasTrabajadas * 60), estado: g.incompleta ? 'incompleta' : 'valida', duplicadas: g.duplicadas, origenes: [...g.origenes] })
        }
    }
    return jornadas
}

/** Valida que la suma de porcentajes simultáneos no exceda el 100 %. */
export function validarAsignacionesProductivas(asignaciones: AsignacionProductiva[]) {
    for (const a of asignaciones) {
        if (![...sedesProductivas, 'sin_capacidad'].includes(a.unidad) || !Number.isInteger(a.porcentaje) || a.porcentaje < 1 || a.porcentaje > 100 || (a.unidad === 'sin_capacidad' && a.porcentaje !== 100)) throw new Error('Sede o porcentaje inválido.')
        if (a.hasta && fechaAsignacion(a.hasta) < fechaAsignacion(a.desde)) throw new Error('La fecha Hasta no puede preceder a Desde.')
    }
    const porEmpleado = new Map<string, AsignacionProductiva[]>()
    for (const a of asignaciones) porEmpleado.set(a.empleadoId, [...(porEmpleado.get(a.empleadoId) ?? []), a])
    for (const lista of porEmpleado.values()) {
        const cortes = new Set<string>()
        for (const a of lista) { cortes.add(fechaAsignacion(a.desde)); if (a.hasta) cortes.add(sumarDiasRRHH(fechaAsignacion(a.hasta), 1)) }
        for (const dia of cortes) {
            const vigentes = lista.filter(a => fechaAsignacion(a.desde) <= dia && (!a.hasta || fechaAsignacion(a.hasta) >= dia))
            if (vigentes.reduce((s, a) => s + a.porcentaje, 0) > 100) throw new Error('Las asignaciones simultáneas superan el 100 % de la jornada.')
            if (vigentes.some(a => a.unidad === 'sin_capacidad') && vigentes.length > 1) throw new Error('La exclusión no puede superponerse con otra asignación.')
            if (new Set(vigentes.map(a => a.unidad)).size !== vigentes.length) throw new Error('Una unidad no puede tener dos asignaciones simultáneas del mismo empleado.')
        }
    }
}

export function calcularProductividadLaboral(input: { capacidad: ReporteCapacidadProductiva; empleados: EmpleadoProductivo[]; asignaciones: AsignacionProductiva[]; fichadas: FichadaProductiva[]; inasistencias: InasistenciaProductiva[]; plan: PlanificacionHorario; incluirDetalle: boolean; dotacionValidada?: Partial<Record<SedeProductiva, boolean>>; actividadHistorica?: Array<{ empleadoId: string; primera: string; ultima: string }> }) {
    const { capacidad, empleados, asignaciones, fichadas, inasistencias, plan, incluirDetalle, dotacionValidada = {}, actividadHistorica } = input
    if (capacidad.filtros.familia || capacidad.filtros.origen || capacidad.filtros.unidad) throw new Error('La productividad laboral requiere el volumen completo por sede, sin filtros por unidad, familia u origen.')
    validarAsignacionesProductivas(asignaciones)
    const jornadas = normalizarJornadas(fichadas)
    const porDiaEmpleado = new Map(jornadas.map(j => [`${j.empleadoId}|${j.fecha}`, j]))
    const ausencias = new Map<string, InasistenciaProductiva[]>()
    for (const a of inasistencias) { const k = `${a.empleadoId}|${fechaClaveRRHH(a.fecha)}`; ausencias.set(k, [...(ausencias.get(k) ?? []), a]) }
    const incidencias: IncidenciaProductividad[] = []
    const emitir = (fecha: string, unidad: SedeProductiva | null, empleadoId: string | null, tipo: string, detalleTexto: string, clase: 'dato' | 'operativa' = 'dato') => incidencias.push({ fecha, unidad, empleadoId: incluirDetalle ? empleadoId : null, tipo, detalle: detalleTexto, clase })
    const detalle: Array<{ fecha: string; unidad: SedeProductiva; empleadoId: string; nombre: string; porcentaje: number; horas: number; normales: number; extras: number; estado: string }> = []
    const filas: Fila[] = []
    const unidadesIncluidas = sedesProductivas.filter(sede => !capacidad.filtros.fabrica || capacidad.filtros.fabrica === sede)
    const actividad = new Map<string, { primera: string; ultima: string }>()
    for (const j of jornadas) {
        const a = actividad.get(j.empleadoId)
        actividad.set(j.empleadoId, { primera: a?.primera && a.primera < j.fecha ? a.primera : j.fecha, ultima: a?.ultima && a.ultima > j.fecha ? a.ultima : j.fecha })
    }
    if (actividadHistorica) for (const a of actividadHistorica) actividad.set(a.empleadoId, { primera: a.primera, ultima: a.ultima })
    const asignacionesDelDia = (fecha: string) => empleados.flatMap(empleado => {
        if (empleado.rol === 'ADMIN_OPS') return []
        if (empleado.fechaIngreso && empleado.fechaIngreso.toISOString().slice(0, 10) > fecha) return []
        const manuales = asignaciones.filter(a => a.empleadoId === empleado.id && fechaAsignacion(a.desde) <= fecha && (!a.hasta || fechaAsignacion(a.hasta) >= fecha))
        if (manuales.length) return manuales
        // Confirmación operativa: el legajo representa la sede histórica del 01/09 al 30/11/2026.
        if (fecha < '2026-09-01' || fecha > '2026-11-30' || empleado.rol !== 'PRODUCCION' || !empleado.sedeLegajo) return []
        const tramo = actividad.get(empleado.id)
        if (!empleado.activo && (!tramo || fecha < tramo.primera || fecha > tramo.ultima)) return []
        return [{ id: `legajo:${empleado.id}`, empleadoId: empleado.id, unidad: empleado.sedeLegajo, desde: new Date('2026-09-01T03:00:00Z'), hasta: new Date('2026-11-30T03:00:00Z'), porcentaje: 100, retrospectiva: true }]
    })
    for (const dia of capacidad.dias) for (const unidad of unidadesIncluidas) {
        const activas = asignacionesDelDia(dia.fecha).filter(a => a.unidad === unidad)
        let minutos = 0, normales = 0, extras = 0, programadas = 0, presentes = 0, ausentes = 0, incompletos = 0, sinMarca = 0, retrospectivas = 0
        for (const a of activas) {
            const e = empleados.find(x => x.id === a.empleadoId)!
            const j = porDiaEmpleado.get(`${e.id}|${dia.fecha}`)
            const ausencia = seleccionarInasistenciaPreferida(ausencias.get(`${e.id}|${dia.fecha}`) ?? [])
            const horario = resolverHorarioPlanificado(plan, e.id, dia.fecha)
            if (horario) programadas += horario.horasEsperadas * a.porcentaje / 100
            if (a.retrospectiva) retrospectivas++
            if (j?.duplicadas) emitir(dia.fecha, unidad, e.id, 'fichada_duplicada', `${j.duplicadas} marcas duplicadas; se contó una sola vez.`)
            let estado = 'sin fichadas', m = 0, n = 0, x = 0
            if (j?.estado === 'incompleta') { incompletos++; estado = 'incompleta'; emitir(dia.fecha, unidad, e.id, 'fichada_incompleta', 'Jornada incompleta; horas excluidas de la productividad.') }
            else if (j && j.minutos > 0) {
                m = j.minutos * a.porcentaje / 100
                n = Math.min(j.minutos, 480) * a.porcentaje / 100
                x = Math.max(0, j.minutos - 480) * a.porcentaje / 100
                minutos += m; normales += n; extras += x; presentes++; estado = 'presente'
            } else if (ausencia && !['TRABAJO', 'TARDANZA'].includes(ausencia.tipo) && !esAusenciaAutomaticaPorFaltaDeFichada(ausencia)) { ausentes++; estado = ausencia.tipo === 'FRANCO' || ausencia.tipo === 'FERIADO' ? 'no programado' : 'ausente' }
            else if (horario?.esFranco) estado = 'no programado'
            else { sinMarca++; emitir(dia.fecha, unidad, e.id, 'sin_fichadas', 'Asignación sin fichadas ni ausencia confirmada.') }
            if (incluirDetalle) detalle.push({ fecha: dia.fecha, unidad, empleadoId: e.id, nombre: `${e.nombre} ${e.apellido ?? ''}`.trim(), porcentaje: a.porcentaje, horas: m / 60, normales: n / 60, extras: x / 60, estado })
        }
        const volumen = unidad === 'gutierrez' ? dia.gutierrez : dia.unidades.villa_elisa
        const comparable = !!volumen && !!dotacionValidada[unidad] && activas.length > 0 && incompletos === 0 && sinMarca === 0 && minutos > 0 && capacidad.completo
        const calidad = !volumen ? 'volumen no verificable' : !dotacionValidada[unidad] ? 'dotación pendiente de validar' : !activas.length ? 'sin operarios identificados' : incompletos || sinMarca ? 'asistencia incompleta' : !minutos ? 'sin horas presentes' : !capacidad.completo ? 'fuente comercial incompleta' : 'comparable'
        if (volumen && !comparable) emitir(dia.fecha, unidad, null, !minutos && unidad === 'villa_elisa' ? 'venta_sin_horas' : 'volumen_sin_horas', 'Volumen visible; productividad no calculable. Las ventas pueden haberse elaborado hasta 72 horas antes.', !minutos && unidad === 'villa_elisa' ? 'operativa' : 'dato')
        if (!volumen && minutos) emitir(dia.fecha, unidad, null, 'horas_sin_volumen', 'Horas presentes sin volumen verificable.')
        filas.push({ fecha: dia.fecha, unidad, planchas: volumen?.planchas ?? null, bruto: volumen?.bruto ?? null, rechazos: volumen?.rechazos ?? null,
            horas: minutos / 60, normales: normales / 60, extras: extras / 60, programadas: programadas || null, asignados: activas.length, presentes, ausentes,
            incompletos, sinMarca, cobertura: activas.length ? (activas.length - incompletos - sinMarca) / activas.length : 0, comparable,
            productividad: comparable ? volumen!.planchas / (minutos / 60) : null, origen: unidad === 'gutierrez' ? 'mixto' : 'indirecto', calidad, retrospectivas })
    }
    // Presencia sin asignación: sólo IDs autorizados; nunca inferir equipo desde la ubicación actual.
    let minutosSinAsignar = 0
    for (const j of jornadas) if (j.fecha >= capacidad.filtros.desde && j.fecha <= capacidad.filtros.hasta && j.minutos > 0) {
        const porcentaje = asignacionesDelDia(j.fecha).filter(a => a.empleadoId === j.empleadoId).reduce((s, a) => s + a.porcentaje, 0)
        if (porcentaje < 100 && porcentaje > 0) { minutosSinAsignar += j.minutos * (100 - porcentaje) / 100; emitir(j.fecha, null, j.empleadoId, 'horas_sin_asignar', `${(j.minutos * (100 - porcentaje) / 6000).toFixed(2)} horas sin unidad productiva.`) }
    }
    const claves = [...unidadesIncluidas, ...(unidadesIncluidas.length > 1 ? ['empresa' as const] : [])]
    const incluye = (clave: typeof claves[number], fila: Fila) => clave === 'empresa' || fila.unidad === clave
    const empresaPendiente = unidadesIncluidas.length > 1 && unidadesIncluidas.some(s => !dotacionValidada[s])
    const agregar = (grupo: Fila[]) => {
        const validas = grupo.filter(f => f.comparable)
        const planchasComparables = validas.reduce((s, f) => s + (f.planchas ?? 0), 0)
        const brutoComparable = validas.reduce((s, f) => s + (f.bruto ?? 0), 0)
        const rechazosComparables = validas.reduce((s, f) => s + (f.rechazos ?? 0), 0)
        const horasComparables = validas.reduce((s, f) => s + f.horas, 0)
        return { planchas: grupo.reduce((s, f) => s + (f.planchas ?? 0), 0), planchasComparables, horas: grupo.reduce((s, f) => s + f.horas, 0), horasComparables,
            brutoComparable, rechazosComparables, productividadBruta: horasComparables > 0 && brutoComparable > 0 ? brutoComparable / horasComparables : null,
            tasaRechazo: brutoComparable > 0 ? rechazosComparables / brutoComparable : null,
            normales: grupo.reduce((s, f) => s + f.normales, 0), extras: grupo.reduce((s, f) => s + f.extras, 0), presentesPromedio: grupo.length ? grupo.reduce((s, f) => s + f.presentes, 0) / new Set(grupo.map(f => f.fecha)).size : 0,
            cobertura: grupo.length ? validas.length / grupo.length : 0, observacionesValidas: validas.length, observacionesExcluidas: grupo.length - validas.length,
            productividad: horasComparables > 0 ? planchasComparables / horasComparables : null }
    }
    const agregarPeriodo = (grupo: Fila[]) => {
        const elegibles = unidadesIncluidas.flatMap(unidad => {
            const filasUnidad = grupo.filter(f => f.unidad === unidad)
            const relevantes = filasUnidad.filter(f => f.asignados > 0 || (f.planchas ?? 0) > 0)
            const valida = !!dotacionValidada[unidad] && relevantes.length > 0 && relevantes.every(f => f.asignados > 0 && f.incompletos === 0 && f.sinMarca === 0)
                && filasUnidad.some(f => f.planchas !== null) && capacidad.completo
            return valida ? relevantes : []
        })
        const planchasComparables = elegibles.reduce((s, f) => s + (f.planchas ?? 0), 0)
        const horasComparables = elegibles.reduce((s, f) => s + f.horas, 0)
        const base = agregar(grupo)
        return { ...base, planchasComparables, horasComparables, observacionesValidas: elegibles.length,
            observacionesExcluidas: grupo.length - elegibles.length, cobertura: grupo.length ? elegibles.length / grupo.length : 0,
            productividad: horasComparables > 0 ? planchasComparables / horasComparables : null }
    }
    const resumen = claves.map(clave => { const base = agregar(filas.filter(f => incluye(clave, f))); return { clave, nombre: clave === 'empresa' ? 'Santa Catalina' : sedeNombre[clave], origen: clave === 'villa_elisa' ? 'indirecto' : 'mixto', dotacionValidada: clave === 'empresa' ? !empresaPendiente : !!dotacionValidada[clave], ...base, productividad: clave === 'empresa' && empresaPendiente ? null : base.productividad } })
    const semanal = claves.flatMap(clave => { const grupos = new Map<string, Fila[]>(); for (const f of filas.filter(f => incluye(clave, f))) { const lunes = sumarDiasRRHH(f.fecha, -((new Date(`${f.fecha}T12:00:00Z`).getUTCDay() + 6) % 7)); grupos.set(lunes, [...(grupos.get(lunes) ?? []), f]) } return [...grupos].map(([lunes, grupo]) => { const base = agregarPeriodo(grupo); return { clave, lunes, desde: grupo[0].fecha, hasta: grupo.at(-1)!.fecha, parcial: new Set(grupo.map(f => f.fecha)).size < 7, ...base, productividad: clave === 'empresa' && empresaPendiente ? null : base.productividad } }) })
    const moviles = [7, 14, 28].flatMap(ventana => claves.flatMap(clave => capacidad.dias.flatMap((d, i) => { if (i + ventana > capacidad.dias.length) return []; const grupo = filas.filter(f => incluye(clave, f) && f.fecha >= d.fecha && f.fecha <= capacidad.dias[i + ventana - 1].fecha); const base = agregarPeriodo(grupo); return [{ clave, ventana, desde: d.fecha, hasta: capacidad.dias[i + ventana - 1].fecha, ...base, productividad: clave === 'empresa' && empresaPendiente ? null : base.productividad }] })))
    const estadisticas = claves.map(clave => { const grupo = filas.filter(f => incluye(clave, f)); const validas = clave === 'empresa'
        ? empresaPendiente ? [] : capacidad.dias.flatMap(dia => { const delDia = grupo.filter(f => f.fecha === dia.fecha); if (delDia.length !== unidadesIncluidas.length || delDia.some(f => !f.comparable)) return []; const horas = delDia.reduce((s, f) => s + f.horas, 0); const planchas = delDia.reduce((s, f) => s + (f.planchas ?? 0), 0); return horas > 0 ? [{ fecha: dia.fecha, horas, planchas, productividad: planchas / horas }] : [] })
        : grupo.filter(f => f.productividad !== null).map(f => ({ fecha: f.fecha, horas: f.horas, planchas: f.planchas ?? 0, productividad: f.productividad! })); const valores = validas.map(f => f.productividad); const promedio = valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null; return { clave, ponderada: resumen.find(r => r.clave === clave)!.productividad, mediana: percentil(valores, .5), p25: percentil(valores, .25), p50: percentil(valores, .5), p75: percentil(valores, .75), p90: percentil(valores, .9), variabilidad: promedio === null ? null : Math.sqrt(valores.reduce((s, v) => s + (v - promedio) ** 2, 0) / valores.length), observacionesValidas: valores.length, observacionesExcluidas: new Set(grupo.map(f => f.fecha)).size - valores.length, maximoDiarioRegistrado: null, volumenPromedioJornada: validas.length ? validas.reduce((s, f) => s + f.planchas, 0) / validas.length : null, horasPromedioJornada: validas.length ? validas.reduce((s, f) => s + f.horas, 0) / validas.length : null, porDiaSemana: Array.from({ length: 7 }, (_, diaSemana) => { const g = validas.filter(f => new Date(`${f.fecha}T12:00:00Z`).getUTCDay() === diaSemana); const h = g.reduce((s, f) => s + f.horas, 0); return { diaSemana, observaciones: g.length, productividad: h > 0 ? g.reduce((s, f) => s + f.planchas, 0) / h : null } }) } })
    const jornadasTipo = ['normal', 'extraordinaria', 'dotacion_incompleta', 'insuficiente'].map(tipo => { const grupo = filas.filter(f => tipo === 'extraordinaria' ? f.comparable && f.extras > 0 : tipo === 'normal' ? f.comparable && f.extras === 0 : tipo === 'dotacion_incompleta' ? f.incompletos + f.sinMarca > 0 : !f.comparable); const base = agregar(grupo); return { tipo, jornadas: grupo.length, ...base, productividad: empresaPendiente ? null : base.productividad } })
    return { filtros: capacidad.filtros, actualizado: capacidad.actualizado, resumen, dias: filas, semanal, moviles, estadisticas, jornadasTipo, incidencias,
        detalle: incluirDetalle ? detalle : undefined, mix: capacidad.composicion, mixDiario: capacidad.composicionDiaria ?? [], horasSinAsignarDePersonalParcial: minutosSinAsignar / 60,
        coberturaHistorica: { asignacionesManuales: asignaciones.length, operariosLegajo: empleados.filter(e => e.rol === 'PRODUCCION' && e.sedeLegajo).length, jornadasConFichadas: jornadas.length, observacionesComparables: filas.filter(f => f.comparable).length },
        dotacionValidada: Object.fromEntries(sedesProductivas.map(s => [s, !!dotacionValidada[s]])) as Record<SedeProductiva, boolean>,
        aclaracion: 'Horas de presencia de operarios PRODUCCION asignados a sedes FABRICA, con excepciones históricas explícitas. Gutiérrez tiene un único denominador para estándar y personalizados; no se atribuyen horas por sector. La dotación debe validarse antes de mostrar productividad. Las ventas pueden corresponder a elaboración de hasta 72 horas antes y el rendimiento marginal de horas extras no puede inferirse.' }
}

export type ReporteProductividadLaboral = ReturnType<typeof calcularProductividadLaboral>
