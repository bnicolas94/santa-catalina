import { fechaClaveRRHH, sumarDiasRRHH } from '../rrhh/fechas'
import { rangoHistoricoLiquidacion } from '../payroll/liquidaciones'
import { nombreEmpleadoApellidoPrimero } from '../rrhh/nombres-empleados'
import { normalizarTipoLiquidacion } from './liquidaciones'
import { fechaPagoSacHistorico } from '../payroll/sac-historico'

export function periodoAnterior(desde: string, hasta: string) {
    const fin = sumarDiasRRHH(desde, -1)
    const mesCompleto = desde.endsWith('-01') && desde.slice(0, 7) === hasta.slice(0, 7) && sumarDiasRRHH(hasta, 1).endsWith('-01')
    const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000 + 1
    return { desde: mesCompleto ? fin.slice(0, 7) + '-01' : sumarDiasRRHH(desde, -dias), hasta: fin }
}

export function imputacion(l: { periodoHasta: Date | null; periodo: string; tipo: string; desglose: unknown; fechaGeneracion: Date }) {
    const tipo = normalizarTipoLiquidacion(l.tipo, l.periodo)
    const pagoHistorico = tipo === 'SAC' && fechaPagoSacHistorico(l.desglose)
    if (pagoHistorico) return { fecha: pagoHistorico, estimado: false }
    const habitual = tipo === 'NORMAL'
    const cierre = habitual && (l.periodoHasta ? fechaClaveRRHH(l.periodoHasta) : rangoHistoricoLiquidacion(l.periodo, l.desglose)?.hasta)
    return { fecha: cierre || fechaClaveRRHH(l.fechaGeneracion), estimado: habitual && !cierre }
}

interface Recibo {
    empleadoId: string
    empleado: { nombre: string; apellido: string | null; ubicacion: { nombre: string } | null; area: { nombre: string } | null }
    totalNeto: number
    descuentosPrestamos: number
    horasExtras: number
    ajusteHorasExtras: number
    montoHorasExtras: number
}

export function panoramaNomina(recibos: Recibo[]) {
    function agrupar(clave: (r: Recibo) => string, nombre: (r: Recibo) => string = clave) {
        const filas = new Map<string, { id: string; nombre: string; bruto: number; neto: number; horas: number; ajustes: number; importe: number }>()
        for (const r of recibos) {
            const id = clave(r)
            const fila = filas.get(id) ?? { id, nombre: nombre(r), bruto: 0, neto: 0, horas: 0, ajustes: 0, importe: 0 }
            fila.bruto += r.totalNeto + r.descuentosPrestamos
            fila.neto += r.totalNeto
            fila.horas += r.horasExtras
            fila.ajustes += r.ajusteHorasExtras
            fila.importe += r.montoHorasExtras
            filas.set(id, fila)
        }
        return [...filas.values()].sort((a, b) => b.neto - a.neto)
    }
    const personas = agrupar(r => r.empleadoId, r => nombreEmpleadoApellidoPrimero(r.empleado))
    return {
        cantidad: personas.length,
        bruto: personas.reduce((s, p) => s + p.bruto, 0),
        neto: personas.reduce((s, p) => s + p.neto, 0),
        horas: personas.reduce((s, p) => s + p.horas, 0),
        importe: personas.reduce((s, p) => s + p.importe, 0),
        sedes: agrupar(r => r.empleado.ubicacion?.nombre || 'Sin sede'),
        areas: agrupar(r => r.empleado.area?.nombre || 'Sin área'),
        ranking: personas.filter(p => p.horas || p.ajustes || p.importe).sort((a, b) => b.horas - a.horas || b.importe - a.importe),
    }
}

// Las altas antiguas se guardaron como fechas de calendario a medianoche UTC.
export function fechaLegajo(fecha: Date) {
    return fecha.toISOString().endsWith('T00:00:00.000Z') ? fecha.toISOString().slice(0, 10) : fechaClaveRRHH(fecha)
}
