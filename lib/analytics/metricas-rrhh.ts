import { fechaClaveRRHH, instanteRRHH, sumarDiasRRHH, validarFechaCivilRRHH } from '@/lib/rrhh/fechas'
import { resolverHorarioPlanificado, type PlanificacionHorario } from '../rrhh/horarios'
import { fechaLegajo } from './panorama'

export interface EmpleadoMetricaRRHH {
    id: string
    nombre: string
    apellido?: string | null
    fechaIngreso?: Date | string | null
    egreso?: string
    diasTrabajoSemana?: string | null
    jornal?: number
    sueldoBaseMensual?: number
    cicloPago?: string | null
    rolRel?: { jornal?: number; cicloPago?: string | null } | null
}

export interface EntradaMetricaRRHH {
    empleadoId: string
    fechaHora: Date | string
    horaObjetivo?: string | null
    toleranciaMinutos?: number | null
    empleadoNombre: string
}

export interface AusenciaMetricaRRHH {
    empleadoId: string
    fecha: Date | string
    tipo?: string | null
}

const NOMBRES_DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
const TIPOS_NO_AUSENCIA = new Set(['TARDANZA', 'FRANCO', 'FERIADO', 'TRABAJO', 'VACACIONES'])

function normalizarTexto(valor: string): string {
    return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

export function esDiaLaboralRRHH(configuracion: string | null | undefined, diaSemana: number): boolean {
    const dias = normalizarTexto(configuracion || 'Lunes a Viernes')
    if (dias.includes('todos')) return true
    if (dias.includes('lunes a sabado')) return diaSemana >= 1 && diaSemana <= 6
    if (dias.includes('lunes a viernes')) return diaSemana >= 1 && diaSemana <= 5
    return dias.includes(NOMBRES_DIAS[diaSemana])
}

export function valorDiaEmpleado(empleado: EmpleadoMetricaRRHH): number {
    const jornalEmpleado = empleado.jornal || 0
    const jornalRol = empleado.rolRel?.jornal || 0
    const monto = jornalEmpleado > 0 ? jornalEmpleado : jornalRol > 0 ? jornalRol : empleado.sueldoBaseMensual || 0
    const ciclo = jornalEmpleado > 0
        ? empleado.cicloPago || 'SEMANAL'
        : jornalRol > 0
            ? empleado.rolRel?.cicloPago || 'SEMANAL'
            : 'MENSUAL'

    if (ciclo === 'DIARIO') return monto
    if (ciclo === 'MENSUAL') return monto / 30
    if (ciclo === 'QUINCENAL') return monto / 15
    return monto / 6
}

export function calcularPuntualidadRRHH(entradas: EntradaMetricaRRHH[]) {
    const porEmpleado = new Map<string, { nombre: string; entradas: number; puntuales: number }>()
    const detalleTardanzas: Array<{
        empleadoId: string
        empleadoNombre: string
        fecha: Date
        horaFichada: string
        horaEsperada: string
        minutosRetraso: number
    }> = []
    let totalEntradasEvaluables = 0

    const primeras = new Map<string, EntradaMetricaRRHH>()
    for (const entrada of entradas) {
        const clave = entrada.empleadoId + ':' + fechaClaveRRHH(entrada.fechaHora)
        const previa = primeras.get(clave)
        if (!previa || new Date(entrada.fechaHora) < new Date(previa.fechaHora)) primeras.set(clave, entrada)
    }
    for (const entrada of primeras.values()) {
        if (!entrada.horaObjetivo || !/^\d{1,2}:\d{2}$/.test(entrada.horaObjetivo)) {
            continue
        }
        totalEntradasEvaluables++
        const actual = porEmpleado.get(entrada.empleadoId) || { nombre: entrada.empleadoNombre, entradas: 0, puntuales: 0 }
        actual.entradas++
        porEmpleado.set(entrada.empleadoId, actual)

        const fechaHora = entrada.fechaHora instanceof Date ? entrada.fechaHora : new Date(entrada.fechaHora)
        const fechaCivil = fechaClaveRRHH(fechaHora)
        const [hora, minuto] = entrada.horaObjetivo.split(':').map(Number)
        const esperada = instanteRRHH(fechaCivil, `${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}:00`)
        const tolerancia = entrada.toleranciaMinutos ?? 10
        const minutosRetraso = Math.floor((fechaHora.getTime() - esperada.getTime()) / 60_000)

        if (minutosRetraso > tolerancia) {
            detalleTardanzas.push({
                empleadoId: entrada.empleadoId,
                empleadoNombre: entrada.empleadoNombre,
                fecha: fechaHora,
                horaFichada: fechaHora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Buenos_Aires' }),
                horaEsperada: entrada.horaObjetivo,
                minutosRetraso,
            })
        } else {
            actual.puntuales++
        }
    }

    const indicePuntualidad = [...porEmpleado.entries()].map(([empleadoId, dato]) => ({
        empleadoId,
        nombre: dato.nombre,
        entradas: dato.entradas,
        puntuales: dato.puntuales,
        porcentaje: dato.entradas > 0 ? Number(((dato.puntuales / dato.entradas) * 100).toFixed(1)) : 100,
    })).sort((a, b) => b.porcentaje - a.porcentaje)

    return {
        totalEntradas: totalEntradasEvaluables,
        tardanzas: detalleTardanzas.length,
        porcentajeTardanzas: totalEntradasEvaluables > 0 ? (detalleTardanzas.length / totalEntradasEvaluables) * 100 : 0,
        detalleTardanzas,
        indicePuntualidad,
        rankingMejores: indicePuntualidad.slice(0, 5),
        rankingPeores: [...indicePuntualidad].sort((a, b) => a.porcentaje - b.porcentaje).slice(0, 5),
    }
}

export function calcularAusentismoRRHH(input: {
    plan?: PlanificacionHorario
    entradas?: EntradaMetricaRRHH[]
    empleados: EmpleadoMetricaRRHH[]
    ausencias: AusenciaMetricaRRHH[]
    feriados: Array<Date | string>
    desde: string
    hasta: string
}) {
    const desde = validarFechaCivilRRHH(input.desde)
    const hasta = validarFechaCivilRRHH(input.hasta)
    const feriados = new Set(input.feriados.map(fechaClaveRRHH))
    const empleados = new Map(input.empleados.map(empleado => [empleado.id, empleado]))
    const jornadasEsperadas = new Set<string>()
    const horarios = new Map<string, ReturnType<typeof resolverHorarioPlanificado>>()
    const claveDia = (v: Date | string) => typeof v === 'string' && v.length === 10 ? v : fechaClaveRRHH(v)
    const novedades = new Map<string, string>()
    for (const a of input.ausencias) {
        const clave = a.empleadoId + ':' + claveDia(a.fecha)
        if (!novedades.has(clave) || a.tipo === 'VACACIONES') novedades.set(clave, a.tipo || 'OTRA')
    }

    let fecha = desde
    while (fecha <= hasta) {
        if (!feriados.has(fecha)) {
            const diaSemana = new Date(`${fecha}T12:00:00Z`).getUTCDay()
            for (const empleado of input.empleados) {
                const ingreso = empleado.fechaIngreso instanceof Date ? fechaLegajo(empleado.fechaIngreso) : empleado.fechaIngreso && claveDia(empleado.fechaIngreso)
                if ((ingreso && ingreso > fecha) || (empleado.egreso && empleado.egreso < fecha)) continue
                const clave = empleado.id + ':' + fecha
                const horario = input.plan ? resolverHorarioPlanificado(input.plan, empleado.id, fecha) : null
                const tipo = novedades.get(clave)
                if (tipo === 'VACACIONES' || tipo === 'FRANCO' || tipo === 'FERIADO') continue
                if (horario ? !horario.esFranco : esDiaLaboralRRHH(empleado.diasTrabajoSemana, diaSemana)) {
                    jornadasEsperadas.add(clave)
                    horarios.set(clave, horario)
                }
            }
        }
        fecha = sumarDiasRRHH(fecha, 1)
    }

    const presentes = new Set<string>()
    const evaluables = (input.entradas || []).flatMap(entrada => {
        const clave = entrada.empleadoId + ':' + claveDia(entrada.fechaHora)
        if (!jornadasEsperadas.has(clave)) return []
        presentes.add(clave)
        const turno = horarios.get(clave)
        return [turno ? { ...entrada, horaObjetivo: turno.horaInicio, toleranciaMinutos: turno.toleranciaMinutos } : entrada]
    })
    const ausenciasComputables = new Set<string>()
    let justificadas = 0, injustificadas = 0
    for (const [clave, tipo] of novedades) {
        if (TIPOS_NO_AUSENCIA.has(tipo) || presentes.has(clave) || !jornadasEsperadas.has(clave)) continue
        ausenciasComputables.add(clave)
        if (tipo === 'INJUSTIFICADA' || tipo === 'CON_AVISO_INJUSTIFICADA') injustificadas++
        else if (tipo.startsWith('JUSTIFICADA') || tipo === 'ENFERMEDAD') justificadas++
    }

    const costoAusentismo = [...ausenciasComputables].reduce((total, clave) => {
        const empleado = empleados.get(clave.split(':')[0])
        return total + (empleado ? valorDiaEmpleado(empleado) : 0)
    }, 0)

    return {
        ausencias: ausenciasComputables.size,
        puntualidad: calcularPuntualidadRRHH(evaluables),
        justificadas, injustificadas,
        otras: ausenciasComputables.size - justificadas - injustificadas,
        sinEntrada: jornadasEsperadas.size - presentes.size - ausenciasComputables.size,
        conEntrada: presentes.size,
        jornadasEsperadas: jornadasEsperadas.size,
        porcentajeAusentismo: jornadasEsperadas.size > 0 ? (ausenciasComputables.size / jornadasEsperadas.size) * 100 : 0,
        costoAusentismo,
    }
}
