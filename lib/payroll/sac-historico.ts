import { validarFechaCivilRRHH } from '../rrhh/fechas'

export const ORIGEN_SAC_HISTORICO = 'SAC_PAGO_HISTORICO'

export function formatoPeriodoSac(anio: number, semestre: 1 | 2) {
    const primero = semestre === 1
    return {
        etiqueta: `${primero ? 'Primer' : 'Segundo'} semestre de ${anio}`,
        desde: `${anio}-${primero ? '01' : '07'}-01`,
        hasta: `${anio}-${primero ? '06-30' : '12-31'}`,
    }
}

export function fechaPagoSacHistorico(desglose: unknown): string | null {
    if (!desglose || typeof desglose !== 'object' || Array.isArray(desglose)) return null
    const d = desglose as Record<string, unknown>
    if (d.origen !== ORIGEN_SAC_HISTORICO || typeof d.fechaPago !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.fechaPago)) return null
    try { return validarFechaCivilRRHH(d.fechaPago) } catch { return null }
}
