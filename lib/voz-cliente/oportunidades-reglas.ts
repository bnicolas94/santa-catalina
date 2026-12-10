import type { VozEstadoOportunidad } from '@prisma/client'
import { fechaArgentina, objeto, texto, VozClienteError } from './reglas'
import { diaArgentinaSheet } from '@/lib/google-sheets-caja'

export const TRANSICIONES_OPORTUNIDAD: Record<VozEstadoOportunidad, VozEstadoOportunidad[]> = {
    DETECTADA: ['EN_ANALISIS'], EN_ANALISIS: ['ACCION_PLANIFICADA'],
    ACCION_PLANIFICADA: ['EN_EJECUCION', 'EN_ANALISIS'],
    EN_EJECUCION: ['EN_SEGUIMIENTO', 'EN_ANALISIS', 'ACCION_PLANIFICADA'],
    EN_SEGUIMIENTO: ['CERRADA', 'EN_ANALISIS', 'ACCION_PLANIFICADA'],
    CERRADA: ['EN_ANALISIS'],
}

export const opcional = (v: unknown, n: string, max = 4000) => v == null || v === '' ? null : texto(v, n, max)
export const version = (v: unknown) => {
    if (!Number.isSafeInteger(v) || Number(v) < 1) throw new VozClienteError('Versión inválida.')
    return Number(v)
}
export const listaIds = (v: unknown, nombre: string) => {
    if (v === undefined) return []
    if (!Array.isArray(v) || v.length > 100 || v.some(x => typeof x !== 'string' || !x.trim() || x.length > 100) || new Set(v).size !== v.length)
        throw new VozClienteError(`${nombre}: identificadores inválidos.`)
    return v as string[]
}
export function validarAccion(input: unknown) {
    const d = objeto(input)
    const tipo = texto(d.tipo, 'Tipo', 20), estado = texto(d.estado ?? 'PENDIENTE', 'Estado', 20)
    if (!['CONTENCION', 'CORRECTIVA', 'PREVENTIVA'].includes(tipo) || !['PENDIENTE', 'EN_EJECUCION', 'EJECUTADA', 'CANCELADA'].includes(estado)) throw new VozClienteError('Tipo o estado de acción inválido.')
    const motivo = opcional(d.cancelacionMotivo, 'Motivo de cancelación', 1000)
    if (estado === 'CANCELADA' && !motivo) throw new VozClienteError('La cancelación requiere justificación.')
    const inicioPrevisto = d.inicioPrevisto ? fechaArgentina(d.inicioPrevisto, 'Inicio') : null
    const fechaLimite = d.fechaLimite ? fechaArgentina(d.fechaLimite, 'Límite') : null
    if (inicioPrevisto && fechaLimite && inicioPrevisto > fechaLimite) throw new VozClienteError('El vencimiento no puede anteceder al inicio.')
    if (estado === 'EJECUTADA' && inicioPrevisto && inicioPrevisto > diaArgentinaSheet(new Date())!) throw new VozClienteError('No se puede ejecutar antes del inicio previsto.')
    return { tipo, estado, descripcion: texto(d.descripcion, 'Descripción', 4000), responsableId: opcional(d.responsableId, 'Responsable', 100),
        area: opcional(d.area, 'Área', 150), inicioPrevisto,
        fechaLimite,
        evidencia: opcional(d.evidencia, 'Evidencia'), observaciones: opcional(d.observaciones, 'Observaciones'), cancelacionMotivo: motivo }
}
export function tasasEfectividad(antes: { opiniones: number; incidencias: number; dias: number }, despues: { opiniones: number; incidencias: number; dias: number }, muestraMinima: number) {
    for (const x of [antes, despues]) if (!Number.isSafeInteger(x.opiniones) || !Number.isSafeInteger(x.incidencias) || x.opiniones < 0 || x.incidencias < 0 || x.incidencias > x.opiniones || x.dias < 1) throw new VozClienteError('Muestra inválida.')
    const tasaAntes = antes.opiniones ? antes.incidencias / antes.opiniones * 100 : null
    const tasaDespues = despues.opiniones ? despues.incidencias / despues.opiniones * 100 : null
    return { tasaAntes, tasaDespues, variacionPuntos: tasaAntes === null || tasaDespues === null ? null : tasaDespues - tasaAntes,
        variacionRelativa: tasaAntes === null || tasaDespues === null || tasaAntes === 0 ? null : (tasaDespues - tasaAntes) / tasaAntes * 100,
        evidenciaSuficiente: antes.opiniones >= muestraMinima && despues.opiniones >= muestraMinima && antes.dias === despues.dias }
}
export function validarCierreOportunidad(acciones: { estado: string; tipo: string; cancelacionMotivo: string | null }[], evaluacion: { resultado: string; conclusion: string; oportunidadVersion: number | null } | undefined, versionActual: number, justificacion: string | null) {
    if (acciones.some(a => a.estado !== 'EJECUTADA' && (a.estado !== 'CANCELADA' || !a.cancelacionMotivo))) throw new VozClienteError('Ejecutá o cancelá justificadamente todas las acciones antes de cerrar.')
    if (!evaluacion?.conclusion || evaluacion.oportunidadVersion !== versionActual) throw new VozClienteError('Registrá una evaluación vigente y su conclusión.')
    if (evaluacion.resultado === 'PENDIENTE' || evaluacion.resultado === 'NO_EFECTIVA') throw new VozClienteError('La evaluación pendiente o no efectiva no permite cerrar.')
    if (evaluacion.resultado === 'PARCIAL' && !justificacion) throw new VozClienteError('El cierre parcialmente efectivo requiere justificación adicional.')
    if (evaluacion.resultado === 'EVIDENCIA_INSUFICIENTE' && !justificacion) throw new VozClienteError('El cierre excepcional requiere justificación.')
    if (!['EFECTIVA', 'PARCIAL', 'EVIDENCIA_INSUFICIENTE'].includes(evaluacion.resultado)) throw new VozClienteError('Resultado de evaluación inválido.')
}
export function identidadCategoria(c: { codigo: string; nombre: string; padre?: { codigo: string; nombre: string } | null; identidadSemantica?: string | null }) {
    if (c.identidadSemantica) return c.identidadSemantica
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
    return `${norm(c.padre?.codigo ?? '')}:${norm(c.padre?.nombre ?? '')}:${norm(c.codigo)}:${norm(c.nombre)}`
}
export function identidadAspecto(codigo: string, textoPregunta: string) {
    const norm = textoPregunta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
    return `A:${codigo}:${norm}`
}
