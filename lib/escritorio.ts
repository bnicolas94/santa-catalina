import { canAccessPath, type AccessToken } from './access-control'
import { autorizadas } from './supervision'
export const grupos = ['Inventario', 'Compras', 'Finanzas', 'Ventas', 'Logística', 'Producción', 'Reportes', 'Personal', 'Calidad', 'Sistema'] as const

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
    { ruta: '/logistica/repartos', nombre: 'Repartos', grupo: 4, icono: '📍' },
    { ruta: '/logistica/flota', nombre: 'Flota', grupo: 4, icono: '🚐' },
    { ruta: '/logistica/flota/vehiculos', nombre: 'Vehículos', grupo: 4, icono: '🚚' },
    { ruta: '/logistica/flota/asignacion', nombre: 'Asignación de vehículos', grupo: 4, icono: '📅' },
    { ruta: '/logistica/flota/gastos', nombre: 'Gastos de flota', grupo: 4, icono: '🧾' },
    { ruta: '/logistica/choferes', nombre: 'Choferes', grupo: 4, icono: '👤' },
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
    { ruta: '/empleados', nombre: 'Empleados y legajos', grupo: 7, icono: '👥' },
    { ruta: '/empleados/remotos', nombre: 'Fichado remoto', grupo: 7, icono: '⏱️' },
    { ruta: '/empleados/liquidacion-semanal', nombre: 'Liquidación semanal', grupo: 7, icono: '💰' },
    { ruta: '/empleados/analytics', nombre: 'Analíticas de personal', grupo: 7, icono: '📉' },
    { ruta: '/evaluaciones-candidatos', nombre: 'Evaluación de candidatos', grupo: 7, icono: '📋' },
    { ruta: '/empleados?open=new', nombre: 'Nuevo empleado', grupo: 7, icono: '➕', permiso: 'permisoPersonalLegajos' },
    { ruta: '/empleados?open=import', nombre: 'Importar fichadas', grupo: 7, icono: '📥', permiso: 'permisoPersonalAsistencia' },
    { ruta: '/empleados?open=inasistencias', nombre: 'Inasistencias', grupo: 7, icono: '📅', permiso: 'permisoPersonalAsistencia' },
    { ruta: '/empleados?open=turnos', nombre: 'Turnos', grupo: 7, icono: '🕒', permiso: 'permisoPersonalAsistencia' },
    { ruta: '/empleados?open=licencias', nombre: 'Licencias', grupo: 7, icono: '🗓️', permiso: 'permisoPersonalAsistencia' },
    { ruta: '/empleados?open=sanciones', nombre: 'Sanciones y apercibimientos', grupo: 7, icono: '⚖️', permiso: 'permisoPersonalSanciones' },
    { ruta: '/empleados?open=cierres-mensuales', nombre: 'Cierres mensuales mixtos', grupo: 7, icono: '🗓️', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=horas-adeudadas', nombre: 'Horas extras adeudadas', grupo: 7, icono: '⏱️', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=feriados-adeudados', nombre: 'Feriados adeudados', grupo: 7, icono: '🚩', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=vacaciones', nombre: 'Vacaciones y SAC', grupo: 7, icono: '🏖️', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=mass', nombre: 'Liquidación masiva', grupo: 7, icono: '🏢', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=liquidacion-final', nombre: 'Liquidación final', grupo: 7, icono: '📄', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=recibos', nombre: 'Recibos', grupo: 7, icono: '🖨️', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=historial', nombre: 'Historial de vacaciones', grupo: 7, icono: '📈', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=historial-salarial', nombre: 'Historial salarial', grupo: 7, icono: '💹', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=feriados', nombre: 'Feriados', grupo: 7, icono: '📅', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=conceptos', nombre: 'Conceptos', grupo: 7, icono: '🏷️', permiso: 'permisoPersonalLiquidaciones' },
    { ruta: '/empleados?open=uniformes', nombre: 'Ropa de trabajo', grupo: 7, icono: '👕', permiso: 'ADMIN' },
    { ruta: '/empleados?open=roles', nombre: 'Roles', grupo: 7, icono: '🔑', permiso: 'ADMIN' },
    { ruta: '/diario-errores', nombre: 'Diario de errores', grupo: 8, icono: '📓' },
    { ruta: '/voz-cliente', nombre: 'Voz del cliente', grupo: 8, icono: '💬' },
    { ruta: '/sedes', nombre: 'Sedes', grupo: 9, icono: '📍' },
    { ruta: '/cajas', nombre: 'Cajas por sede', grupo: 9, icono: '💰' },
    { ruta: '/cajas/google-sheets', nombre: 'Integración Google Sheets', grupo: 9, icono: '📊' },
    { ruta: '/cajas/google-sheets/stock', nombre: 'Entregas y stock', grupo: 9, icono: '📦' },
    { ruta: '/pedidos-online-excel', nombre: 'Pedidos online → Excel', grupo: 9, icono: '🔄' },
] as const

export function subcategoria(m: typeof modulos[number] | ReturnType<typeof autorizadas>[number]) {
    if (m.ruta.startsWith('/reportes/pedidos-')) return 'Pedidos'
    if (m.ruta.startsWith('/cajas/google-sheets') || m.ruta === '/pedidos-online-excel') return 'Integraciones'
    if (m.grupo !== 7) return undefined
    if ('permiso' in m) {
        switch (m.permiso) {
            case 'permisoPersonalLiquidaciones': return 'Liquidaciones y recibos'
            case 'permisoPersonalAsistencia': return 'Asistencia'
            case 'ADMIN': return 'Administración'
            default: return 'Legajos'
        }
    }
    if (m.ruta === '/empleados') return 'Legajos'
    if (m.ruta === '/empleados/remotos') return 'Asistencia'
    if (m.ruta === '/evaluaciones-candidatos') return 'Selección'
    return 'Liquidaciones y recibos'
}

export function disponibles(usuario: AccessToken) {
    if (usuario.supervision?.activo) return autorizadas(usuario)
    const local = usuario.ubicacionTipo?.toUpperCase() === 'LOCAL'
    return modulos.filter(m => {
        if (!canAccessPath(m.ruta.split('?')[0], usuario)) return false
        if (m.ruta === '/logistica/choferes' && usuario.rol !== 'ADMIN') {
            return canAccessPath('/logistica/flota', usuario) && usuario.permisos?.permisoPersonal === true
        }
        if ('permiso' in m && usuario.rol !== 'ADMIN') {
            return m.permiso !== 'ADMIN' && usuario.permisos?.[m.permiso] === true
        }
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
    if (base === '/empleados') {
        const accion = new URLSearchParams(ruta.split('#')[0].split('?')[1]).get('open')
        if (accion) return opciones.find(m => m.ruta === '/empleados?open=' + accion)
    }
    // Las páginas reservadas de Personal nunca deben resolverse como un legajo.
    if (/^\/empleados\/[a-zA-Z0-9_-]+$/.test(base) && !modulos.some(m => m.ruta === base)) {
        return opciones.find(m => m.ruta === '/empleados')
    }
    // Resolver las subpantallas explícitamente para no heredar permisos de Logística en Flota.
    if (/^\/logistica\/flota\/vehiculos\/[a-zA-Z0-9_-]+$/.test(base)) {
        return opciones.find(m => m.ruta === '/logistica/flota/vehiculos')
    }
    const detalle = /^\/(productos|proveedores|compras\/ordenes)\/[^/]+$/.exec(base)
    return opciones.find(m => m.ruta === (detalle ? '/' + detalle[1] : base))
}

export type Preferencias = { favoritos: string[]; recientes: string[] }

export function accesosCategoria(actual: number | keyof Preferencias | undefined,
    opciones: ReturnType<typeof disponibles>, preferencias: Preferencias) {
    // Durante el prerender y mientras se resuelve la sesión no hay categorías.
    if (actual === undefined) return []
    if (typeof actual === 'number') return opciones.filter(m => m.grupo === actual)
    return preferencias[actual].flatMap(ruta => opciones.filter(m => m.ruta === ruta))
}

export function preferenciasValidas(datos: unknown, opciones: ReturnType<typeof disponibles>): Preferencias {
    const permitidas = new Set<string>(opciones.map(m => m.ruta))
    const limpiar = (lista: unknown) => Array.isArray(lista)
        ? [...new Set(lista.filter((ruta): ruta is string => typeof ruta === 'string' && permitidas.has(ruta)))] : []
    const valor = datos as Partial<Preferencias> | null
    return { favoritos: limpiar(valor?.favoritos), recientes: limpiar(valor?.recientes).slice(0, 6) }
}

export function registrarReciente(prev: Preferencias, ruta: string, opciones: ReturnType<typeof disponibles>) {
    const modulo = moduloPara(ruta, opciones)
    return modulo ? preferenciasValidas({ ...prev, recientes: [modulo.ruta, ...prev.recientes] }, opciones) : prev
}

export function tituloVentana(ruta: string, nombre: string) {
    const base = ruta.split(/[?#]/)[0]
    if (nombre === 'Empleados y legajos' && base.startsWith('/empleados/')) return 'Legajo'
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
