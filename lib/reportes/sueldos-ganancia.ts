type Liquidacion = { periodo: string; periodoDesde: Date | null; fechaGeneracion: Date; totalNeto: number; estado: string }

export function fechaLiquidacionGanancia(l: Liquidacion) {
    if (l.periodoDesde) return l.periodoDesde.toISOString().slice(0, 10)
    const match = l.periodo.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
    if (match) {
        const [, d, m, a] = match
        const fecha = `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
        const parsed = new Date(fecha)
        if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === fecha) return fecha
    }
    return l.fechaGeneracion.toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
}

export function sumarSueldosGanancia(liquidaciones: Liquidacion[], desde: string, hasta: string) {
    const periodo = liquidaciones.filter(l => {
        const fecha = fechaLiquidacionGanancia(l)
        return fecha >= desde && fecha <= hasta && l.estado !== 'anulado'
    })
    const pagadas = periodo.filter(l => l.estado === 'pagado')
    return { monto: Math.round(pagadas.reduce((s, l) => s + l.totalNeto, 0) * 100) / 100,
        cantidad: pagadas.length, pendientes: periodo.filter(l => l.estado !== 'pagado').length }
}
