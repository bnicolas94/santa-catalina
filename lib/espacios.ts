import { ajustar, distribuir, moduloPara, type Area, type Rect, type disponibles } from './escritorio'

type Opciones = ReturnType<typeof disponibles>
type Ventana = { ruta: string; rect: Rect; z: number; mini?: boolean; max?: boolean; mosaico?: { indice: number; total: number } }
export type Plano = { ruta: string; rect: Rect; mini: boolean; max: boolean }
export type Espacio = { nombre: string; ventanas: Plano[] }

export function capturar(lista: Ventana[], area: Area, opciones: Opciones): Plano[] {
    if (!area.width || !area.height) return []
    return [...lista].sort((a, b) => a.z - b.z).flatMap(v => {
        const m = moduloPara(v.ruta, opciones)
        if (!m) return []
        const r = v.mosaico ? distribuir(area, v.mosaico.indice, v.mosaico.total, true) : ajustar(v.rect, area)
        return [{ ruta: m.ruta, mini: !!v.mini, max: !!v.max, rect: {
            left: r.left / area.width, top: r.top / area.height,
            width: r.width / area.width, height: r.height / area.height,
        } }]
    })
}

export function espaciosValidos(valor: unknown, opciones: Opciones): Espacio[] {
    if (!Array.isArray(valor)) return []
    const rutas = new Set<string>(opciones.map(m => m.ruta))
    return valor.flatMap(e => {
        if (typeof e?.nombre !== 'string' || !e.nombre.trim() || !Array.isArray(e.ventanas)) return []
        const ventanas = e.ventanas.flatMap((v: Plano) => {
            if (!rutas.has(v?.ruta) || !v.rect) return []
            const { width, height, left, top } = v.rect
            if (![width, height, left, top].every(n => Number.isFinite(n) && n >= 0 && n <= 1) || !width || !height) return []
            return [{ ruta: v.ruta, mini: v.mini === true, max: v.max === true, rect: { width, height, left, top } }]
        })
        return ventanas.length ? [{ nombre: e.nombre.trim().slice(0, 40), ventanas }] : []
    })
}

export function posicion(r: Rect, area: Area): Rect {
    const width = Math.min(r.width, 1 - r.left) * area.width
    const height = Math.min(r.height, 1 - r.top) * area.height
    return { width, height, left: r.left * area.width, top: r.top * area.height }
}
