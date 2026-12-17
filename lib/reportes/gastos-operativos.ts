export type CategoriaOperativa = { id: string; nombre: string; esOperativo: boolean; activo: boolean }
export type GastoCategoria = CategoriaOperativa & { monto: number; cantidad: number }
export type CambioOperativo = { id: string; esOperativo: boolean }

export function validarCambiosOperativos(body: unknown): CambioOperativo[] | null {
    const lista = body && typeof body === 'object' && 'cambios' in body ? body.cambios : [body]
    if (!Array.isArray(lista) || !lista.length || lista.length > 500) return null
    const ids = new Set<string>()
    const cambios: CambioOperativo[] = []
    for (const item of lista) {
        if (!item || typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id) ||
            typeof item.esOperativo !== 'boolean') return null
        ids.add(item.id)
        cambios.push({ id: item.id, esOperativo: item.esOperativo })
    }
    return cambios.sort((a, b) => a.id.localeCompare(b.id))
}

export function resumenOperativo(categorias: GastoCategoria[], cambios: CambioOperativo[] = []) {
    const nuevos = new Map(cambios.map(c => [c.id, c.esOperativo]))
    let incluido = 0, excluido = 0, anterior = 0
    for (const c of categorias) {
        if (c.esOperativo) anterior += c.monto
        if (nuevos.get(c.id) ?? c.esOperativo) incluido += c.monto
        else excluido += c.monto
    }
    return {
        gastos: Math.round(incluido * 100) / 100,
        excluidos: Math.round(excluido * 100) / 100,
        impacto: (Math.round(anterior * 100) - Math.round(incluido * 100)) / 100,
    }
}
