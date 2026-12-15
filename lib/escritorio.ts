import { canAccessPath, type AccessToken } from './access-control'
export const grupos = ['Inventario', 'Compras', 'Finanzas', 'Ventas', 'Logística', 'Producción', 'Reportes'] as const

export const modulos = [
    { ruta: '/productos', nombre: 'Productos', grupo: 0, icono: '📋' },
    { ruta: '/insumos', nombre: 'Insumos', grupo: 0, icono: '📦' },
    { ruta: '/conteos-insumos', nombre: 'Conteos', grupo: 0, icono: '🧮' },
    { ruta: '/costos/transferencias', nombre: 'Transferencias', grupo: 0, icono: '↔️' },
    { ruta: '/stock-sucursales', nombre: 'Stock del local', grupo: 0, icono: '🏪' },
    { ruta: '/stock-sucursales/central', nombre: 'Pedidos de reposición', grupo: 1, icono: '📥' },
    { ruta: '/compras', nombre: 'Compras', grupo: 1, icono: '🛒' },
    { ruta: '/compras/ordenes', nombre: 'Órdenes de compra', grupo: 1, icono: '📝' },
    { ruta: '/proveedores', nombre: 'Proveedores', grupo: 1, icono: '🚛' },
    { ruta: '/costos', nombre: 'Costos', grupo: 2, icono: '📉' },
    { ruta: '/costos/mermas', nombre: 'Mermas', grupo: 2, icono: '🗑️' },
    { ruta: '/costos/categorias', nombre: 'Categorías de costos', grupo: 2, icono: '⚙️' },
    { ruta: '/caja', nombre: 'Caja', grupo: 2, icono: '💰' },
    { ruta: '/pedidos', nombre: 'Pedidos', grupo: 3, icono: '🧾' },
    { ruta: '/clientes', nombre: 'Clientes', grupo: 3, icono: '👥' },
    { ruta: '/importar', nombre: 'Importar pedidos', grupo: 3, icono: '📥' },
    { ruta: '/logistica', nombre: 'Logística', grupo: 4, icono: '🚚' },
    { ruta: '/logistica/repartos', nombre: 'Repartos', grupo: 4, icono: '📍' },
    { ruta: '/logistica/flota', nombre: 'Flota', grupo: 4, icono: '🚐' },
    { ruta: '/produccion', nombre: 'Producción', grupo: 5, icono: '🏭' },
    { ruta: '/produccion/pantalla', nombre: 'Pantalla de stock', grupo: 5, icono: '📺' },
    { ruta: '/produccion/posicionamiento', nombre: 'Posicionamiento', grupo: 5, icono: '📍' },
    { ruta: '/produccion/historial', nombre: 'Historial de posicionamiento', grupo: 5, icono: '📜' },
    { ruta: '/reportes', nombre: 'Reportes generales', grupo: 6, icono: '📊' },
    { ruta: '/reportes/pedidos-online', nombre: 'Pedidos online', grupo: 6, icono: '🛒' },
    { ruta: '/reportes/pedidos-local', nombre: 'Pedidos de local', grupo: 6, icono: '🏪' },
    { ruta: '/reportes/pedidos-conjunto', nombre: 'Pedidos de local y online', grupo: 6, icono: '📈' },
    { ruta: '/reportes/reservas-fiestas', nombre: 'Reservas de fiestas', grupo: 6, icono: '📆' },
    { ruta: '/reportes/whatsapp', nombre: 'Estadísticas de WhatsApp', grupo: 6, icono: '💬' },
] as const

export function disponibles(usuario: AccessToken) {
    const local = usuario.ubicacionTipo?.toUpperCase() === 'LOCAL'
    return modulos.filter(m => {
        if (!canAccessPath(m.ruta, usuario)) return false
        if (m.ruta === '/stock-sucursales') return local
        if (local && usuario.rol !== 'ADMIN' && m.grupo === 5) return m.ruta === '/produccion/pantalla'
        if (m.ruta === '/produccion/historial' || m.ruta === '/produccion/posicionamiento') {
            return usuario.permisos != null || usuario.rol === 'ADMIN' || usuario.rol === 'COORD_PROD'
        }
        return true
    })
}

export function moduloPara(ruta: string, opciones: ReturnType<typeof disponibles>) {
    const base = ruta.split(/[?#]/)[0]
    // Resolver las subpantallas explícitamente para no heredar permisos de Logística en Flota.
    if (/^\/logistica\/flota\/(asignacion|gastos|vehiculos(?:\/[a-zA-Z0-9_-]+)?)$/.test(base)) {
        return opciones.find(m => m.ruta === '/logistica/flota')
    }
    const detalle = /^\/(productos|proveedores|compras\/ordenes)\/[^/]+$/.exec(base)
    return opciones.find(m => m.ruta === (detalle ? '/' + detalle[1] : base))
}

export function tituloVentana(ruta: string, nombre: string) {
    const base = ruta.split(/[?#]/)[0]
    if (base === '/logistica/flota/asignacion') return 'Asignación de vehículos'
    if (base === '/logistica/flota/gastos') return 'Gastos de flota'
    if (base === '/logistica/flota/vehiculos') return 'Vehículos'
    if (base.startsWith('/logistica/flota/vehiculos/')) return 'Ficha de vehículo'
    return nombre
}

export function buscar(texto: string, filtro: string) {
    const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    return normalizar(texto).includes(normalizar(filtro.trim()))
}

export function anclar(area: Area, x: number, y: number) {
    if (y <= 12) return { max: true }
    if (x > 12 && x < area.width - 12) return null
    return { mosaico: { indice: x <= 12 ? 0 : 1, total: 2 } }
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
