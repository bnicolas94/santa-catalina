import { canAccessPath, type AccessToken } from './access-control'

export const modulos = [
    { ruta: '/costos/transferencias', nombre: 'Transferencias' },
    { ruta: '/insumos', nombre: 'Insumos' },
    { ruta: '/caja', nombre: 'Caja' },
] as const

export function disponibles(usuario: AccessToken) {
    return modulos.filter(m => canAccessPath(m.ruta, usuario))
}

export type Area = { width: number; height: number }
export type Rect = Area & { left: number; top: number }

export function ajustar(r: Rect, area: Area): Rect {
    const width = Math.min(area.width, Math.max(430, r.width))
    const height = Math.min(area.height, Math.max(300, r.height))
    return {
        width, height,
        left: Math.max(0, Math.min(r.left, area.width - width)),
        top: Math.max(0, Math.min(r.top, area.height - height)),
    }
}

export function distribuir(area: Area, i: number, total: number, mosaico: boolean): Rect {
    if (!mosaico) {
        const salto = 30 * (i % 5)
        return ajustar({ left: 12 + salto, top: 12 + salto,
            width: Math.min(1020, area.width * .82), height: area.height * .81 }, area)
    }
    const columnas = Math.ceil(Math.sqrt(total))
    const fila = Math.floor(i / columnas)
    const width = area.width / Math.min(columnas, total - fila * columnas)
    const height = area.height / Math.ceil(total / columnas)
    return { left: (i % columnas) * width, top: fila * height, width, height }
}
