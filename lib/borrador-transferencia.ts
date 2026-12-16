export type BorradorTransferencia = {
    lado?: string
    remito?: string
    origenId: string
    destinoId: string
    observaciones: string
    renglones: { insumoId: string; cantidad: string }[]
}

export function leerBorrador(raw: string | null): BorradorTransferencia | null {
    if (!raw) return null
    try {
        const b = JSON.parse(raw)
        if (typeof b?.origenId !== 'string' || typeof b.destinoId !== 'string' ||
            typeof b.observaciones !== 'string' || !Array.isArray(b.renglones) ||
            !b.renglones.length || b.renglones.length > 100) return null
        for (const fila of b.renglones) {
            if (typeof fila?.insumoId !== 'string' || typeof fila.cantidad !== 'string') return null
        }
        if (b.lado !== undefined && !['egreso','ingreso'].includes(b.lado)) return null
        if (b.remito !== undefined && typeof b.remito !== 'string') return null
        return b
    } catch { return null }
}

export function claveBorradores(usuario: string) {
    return 'erp.transferencia.' + encodeURIComponent(usuario) + ':'
}
