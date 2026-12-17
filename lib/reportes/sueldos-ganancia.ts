import { imputacion } from '../analytics/panorama'
import { normalizarTipoLiquidacion } from '../analytics/liquidaciones'

type Liquidacion = Parameters<typeof imputacion>[0] & { totalNeto: number; descuentosPrestamos: number; estado: string }
const pesos = (n: number) => Math.round(n * 100) / 100

export function sumarSueldosGanancia(liquidaciones: Liquidacion[], desde: string, hasta: string) {
    const periodo = liquidaciones.filter(l => {
        const { fecha } = imputacion(l)
        return fecha >= desde && fecha <= hasta && !['anulado', 'borrador'].includes(l.estado)
    })
    const habituales = periodo.filter(l => normalizarTipoLiquidacion(l.tipo, l.periodo) === 'NORMAL')
    const extraordinarias = periodo.filter(l => normalizarTipoLiquidacion(l.tipo, l.periodo) !== 'NORMAL')
    const sumar = (lista: Liquidacion[]) => pesos(lista.reduce((s, l) => s + l.totalNeto + l.descuentosPrestamos, 0))
    const habitual = sumar(habituales)
    const extraordinario = sumar(extraordinarias)
    return { monto: pesos(habitual + extraordinario), habitual, extraordinario,
        netoHabitual: pesos(habituales.reduce((s, l) => s + l.totalNeto, 0)),
        prestamosHabitual: pesos(habituales.reduce((s, l) => s + l.descuentosPrestamos, 0)),
        cantidad: periodo.length, cantidadHabitual: habituales.length,
        cantidadExtraordinaria: extraordinarias.length,
        pendientes: periodo.filter(l => l.estado !== 'pagado').length,
        estimadas: periodo.filter(l => imputacion(l).estimado).length }
}
