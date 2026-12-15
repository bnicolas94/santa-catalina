export type OrdenCompraInput = {
    proveedorId: string
    ubicacionId: string | null
    observaciones: string | null
    detalles: Array<{
        insumoId: string
        cantidad: number
        cantidadBultos: number | null
        unidadesPorBulto: number | null
        observaciones: string | null
    }>
}

function texto(value: unknown, maximo: number): string {
    return typeof value === 'string' ? value.trim().slice(0, maximo) : ''
}

function numeroPositivo(value: unknown): number | null {
    if (value === '' || value === null || value === undefined) return null
    const numero = typeof value === 'number' ? value : Number(value)
    return Number.isFinite(numero) && numero > 0 ? numero : null
}

export function leerOrdenCompraInput(value: unknown): OrdenCompraInput {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Datos de orden inválidos')
    const body = value as Record<string, unknown>
    const proveedorId = texto(body.proveedorId, 100)
    const ubicacionId = texto(body.ubicacionId, 100) || null
    const observaciones = texto(body.observaciones, 1000) || null
    if (!proveedorId) throw new Error('Seleccioná un proveedor')
    if (!Array.isArray(body.detalles) || body.detalles.length < 1 || body.detalles.length > 100) {
        throw new Error('La orden debe tener entre 1 y 100 insumos')
    }
    const detalles = body.detalles.map((raw) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Renglón inválido')
        const item = raw as Record<string, unknown>
        const insumoId = texto(item.insumoId, 100)
        const modoCantidad = item.modoCantidad === 'bultos' ? 'bultos' : 'unidades'
        const cantidadBultos = modoCantidad === 'bultos' ? numeroPositivo(item.cantidadBultos) : null
        const unidadesPorBulto = modoCantidad === 'bultos' ? numeroPositivo(item.unidadesPorBulto) : null
        const cantidadUnidades = modoCantidad === 'unidades' ? numeroPositivo(item.cantidad) : null
        const cantidad = modoCantidad === 'bultos' && cantidadBultos !== null && unidadesPorBulto !== null
            ? cantidadBultos * unidadesPorBulto
            : cantidadUnidades
        if (!insumoId || cantidad === null || cantidad > 1_000_000_000) {
            throw new Error('Cada insumo requiere una cantidad positiva válida')
        }
        return { insumoId, cantidad, cantidadBultos, unidadesPorBulto, observaciones: texto(item.observaciones, 300) || null }
    })
    if (new Set(detalles.map((item) => item.insumoId)).size !== detalles.length) {
        throw new Error('Un insumo no puede repetirse en la misma orden')
    }
    return { proveedorId, ubicacionId, observaciones, detalles }
}
