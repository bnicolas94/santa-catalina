import type { AccessToken, PermissionKey } from './access-control'

export const opciones = ['activo', 'todos', 'exportar', 'imprimir'] as const
export type Supervision = Record<typeof opciones[number], boolean>
export const claveSupervisor = 'supervision.activo'

export function perfil(registros: { clave: string; permitido: boolean }[] = []): Supervision {
    const tiene = (opcion: string) => registros.some(r => r.clave === 'supervision.' + opcion && r.permitido === true)
    return { activo: tiene('activo'), todos: tiene('todos'), exportar: tiene('exportar'), imprimir: tiene('imprimir') }
}

export function valido(valor: unknown): valor is Supervision {
    return !!valor && typeof valor === 'object' && opciones.every(k => typeof (valor as Supervision)[k] === 'boolean')
}

export function consultaSegura(path: string, metodo: string) {
    return ['GET', 'HEAD'].includes(metodo) &&
        (path === '/api/supervision' || /^\/supervision(?:\/[a-z]+)?$/.test(path))
}

function vista(id: string, nombre: string, grupo: number, permiso: PermissionKey | null) {
    return { id, nombre, grupo, permiso, ruta: '/supervision/' + id, icono: '🔎' }
}

export const vistas = [
    vista('insumos', 'Insumos', 0, 'permisoStock'),
    vista('productos', 'Productos', 0, 'permisoStock'),
    vista('transferencias', 'Transferencias', 0, 'permisoTransferencias'),
    vista('compras', 'Compras', 1, 'permisoCompras'),
    vista('proveedores', 'Proveedores', 1, 'permisoCompras'),
    vista('cajas', 'Saldos de caja', 2, 'permisoCaja'),
    vista('movimientos', 'Movimientos de caja', 2, 'permisoCaja'),
    vista('costos', 'Costos', 2, 'permisoCostos'),
    vista('gastos', 'Gastos', 2, 'permisoCostos'),
    vista('pedidos', 'Pedidos', 3, 'permisoPedidos'),
    vista('clientes', 'Clientes', 3, 'permisoClientes'),
    vista('rutas', 'Historial de rutas', 4, 'permisoLogistica'),
    vista('flota', 'Flota', 4, 'permisoFlota'),
    vista('lotes', 'Lotes', 5, 'permisoProduccion'),
    vista('ventas', 'Pedidos por estado', 6, 'permisoReportes'),
    vista('empleados', 'Legajos', 7, 'permisoPersonalLegajos'),
    vista('asistencia', 'Asistencia', 7, 'permisoPersonalAsistencia'),
    vista('liquidaciones', 'Liquidaciones', 7, 'permisoPersonalLiquidaciones'),
    vista('borradores', 'Borradores de liquidación (detalle)', 7, 'permisoPersonalLiquidaciones'),
    vista('prestamos', 'Préstamos', 7, 'permisoPersonalPrestamos'),
    vista('sanciones', 'Sanciones', 7, 'permisoPersonalSanciones'),
    vista('seleccion', 'Evaluaciones', 7, 'permisoPersonalSeleccion'),
    vista('diario', 'Diario de errores', 8, 'permisoDiarioErrores'),
    vista('voz', 'Voz del cliente', 8, 'permisoVozVer'),
    vista('sedes', 'Sedes', 9, null),
    vista('roles', 'Tipos de empleado', 9, null),
]

export function autorizadas(u: AccessToken) {
    if (!u.supervision?.activo) return []
    return vistas.filter(v => u.supervision?.todos || (v.permiso && u.permisos?.[v.permiso] === true))
}
