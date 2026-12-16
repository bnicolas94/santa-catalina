export type PermissionKey =
    | 'permisoDashboard'
    | 'permisoStock'
    | 'permisoTransferencias'
    | 'permisoCaja'
    | 'permisoPersonal'
    | 'permisoPersonalLegajos'
    | 'permisoPersonalAsistencia'
    | 'permisoPersonalLiquidaciones'
    | 'permisoPersonalPrestamos'
    | 'permisoPersonalSanciones'
    | 'permisoPersonalSeleccion'
    | 'permisoProduccion'
    | 'permisoPantallaProduccion'
    | 'permisoCostos'
    | 'permisoCompras'
    | 'permisoClientes'
    | 'permisoPedidos'
    | 'permisoLogistica'
    | 'permisoFlota'
    | 'permisoReportes'
    | 'permisoDiarioErrores'
    | 'permisoAtencion'
    | 'permisoAtencionAdmin'
    | 'permisoVozVer'
    | 'permisoVozCasos'
    | 'permisoVozOportunidades'
    | 'permisoVozEstadisticas'
    | 'permisoVozInvitaciones'
    | 'permisoVozConfiguracion'

export type AccessToken = {
    supervision?: import('./supervision').Supervision
    rol?: string | null
    ubicacionTipo?: string | null
    permisos?: Partial<Record<PermissionKey, boolean>> | null
}

const permisosInternosPersonal = new Set<PermissionKey>([
    'permisoPersonalLegajos',
    'permisoPersonalAsistencia',
    'permisoPersonalLiquidaciones',
    'permisoPersonalPrestamos',
    'permisoPersonalSanciones',
    'permisoPersonalSeleccion',
])

type AccessRule = {
    path: string
    permissions?: PermissionKey[]
    legacyRoles?: string[]
}

// Las reglas más específicas deben declararse primero.
const accessRules: AccessRule[] = [
    // El acceso personal requiere sesión; la API verifica identidad y habilitación en la base.
    { path: '/api/mi-fichado' },
    { path: '/mi-fichado' },
    { path: '/evaluaciones-candidatos', permissions: ['permisoPersonalSeleccion'], legacyRoles: ['ADMIN'] },
    { path: '/api/evaluaciones-candidatos', permissions: ['permisoPersonalSeleccion'], legacyRoles: ['ADMIN'] },
    { path: '/postulaciones', permissions: ['permisoPersonalSeleccion'], legacyRoles: ['ADMIN'] },
    { path: '/api/postulaciones', permissions: ['permisoPersonalSeleccion'], legacyRoles: ['ADMIN'] },
    { path: '/diario-errores', permissions: ['permisoDiarioErrores'], legacyRoles: ['ADMIN'] },
    { path: '/api/diario-errores', permissions: ['permisoDiarioErrores'], legacyRoles: ['ADMIN'] },
    { path: '/voz-cliente/configuracion', permissions: ['permisoVozConfiguracion'], legacyRoles: ['ADMIN'] },
    { path: '/voz-cliente/invitaciones', permissions: ['permisoVozInvitaciones'], legacyRoles: ['ADMIN'] },
    { path: '/voz-cliente/oportunidades', permissions: ['permisoVozOportunidades'], legacyRoles: ['ADMIN'] },
    { path: '/voz-cliente/resumen', permissions: ['permisoVozEstadisticas'], legacyRoles: ['ADMIN'] },
    { path: '/voz-cliente/casos', permissions: ['permisoVozCasos'], legacyRoles: ['ADMIN'] },
    { path: '/voz-cliente/resenas', permissions: ['permisoVozVer'], legacyRoles: ['ADMIN'] },
    { path: '/voz-cliente', permissions: ['permisoVozVer', 'permisoVozCasos', 'permisoVozOportunidades', 'permisoVozEstadisticas', 'permisoVozInvitaciones', 'permisoVozConfiguracion'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente/configuracion', permissions: ['permisoVozConfiguracion'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente/formularios', permissions: ['permisoVozConfiguracion'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente/invitaciones', permissions: ['permisoVozInvitaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente/oportunidades', permissions: ['permisoVozOportunidades'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente/recurrencias', permissions: ['permisoVozOportunidades'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente/resumen', permissions: ['permisoVozEstadisticas'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente/casos', permissions: ['permisoVozCasos'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente/opiniones', permissions: ['permisoVozVer', 'permisoVozCasos'], legacyRoles: ['ADMIN'] },
    { path: '/api/voz-cliente', permissions: ['permisoVozVer', 'permisoVozCasos', 'permisoVozOportunidades', 'permisoVozEstadisticas', 'permisoVozInvitaciones', 'permisoVozConfiguracion'], legacyRoles: ['ADMIN'] },
    { path: '/api/caja/google-sheets', legacyRoles: ['ADMIN'] },
    { path: '/api/pedidos-online-excel', legacyRoles: ['ADMIN'] },
    { path: '/pedidos-online-excel', legacyRoles: ['ADMIN'] },
    { path: '/cajas', legacyRoles: ['ADMIN'] },
    { path: '/api/cajas', legacyRoles: ['ADMIN'] },
    { path: '/sedes', legacyRoles: ['ADMIN'] },
    { path: '/api/sedes', legacyRoles: ['ADMIN'] },
    // La administración de roles puede escalar privilegios y queda reservada a ADMIN.
    { path: '/api/empleados/roles', permissions: ['permisoPersonalLegajos'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/remotos', permissions: ['permisoPersonalAsistencia'], legacyRoles: ['ADMIN'] },
    { path: '/api/admin', legacyRoles: ['ADMIN'] },
    { path: '/api/internal/crm', permissions: ['permisoAtencion', 'permisoAtencionAdmin'], legacyRoles: ['ADMIN'] },
    { path: '/api/pedidos/entregar-masivo', legacyRoles: ['ADMIN', 'ADMIN_OPS'] },

    // Vistas mínimas de sólo lectura para pantallas operativas.
    { path: '/api/operaciones/roles', permissions: ['permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO'] },
    { path: '/api/operaciones/empleados', permissions: ['permisoProduccion', 'permisoCaja', 'permisoLogistica', 'permisoFlota'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO', 'LOGISTICA'] },
    { path: '/api/operaciones/ubicaciones', permissions: ['permisoProduccion', 'permisoStock', 'permisoCaja', 'permisoLogistica'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO', 'ADMIN_OPS', 'LOGISTICA'] },

    // Lecturas auxiliares de Reportes y Flota. Las mutaciones sensibles vuelven
    // a exigir ADMIN dentro de cada handler porque el middleware no distingue métodos.
    { path: '/api/reportes/config', permissions: ['permisoReportes'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/categorias', permissions: ['permisoReportes', 'permisoFlota'], legacyRoles: ['ADMIN'] },

    // Caja y movimientos financieros.
    { path: '/api/mercadopago/reporte', legacyRoles: ['ADMIN'] },
    { path: '/api/mercadopago/diagnostico', legacyRoles: ['ADMIN'] },
    { path: '/api/mercadopago/sincronizar', legacyRoles: ['ADMIN'] },
    { path: '/api/caja', permissions: ['permisoCaja'], legacyRoles: ['ADMIN'] },
    { path: '/api/mercadopago/movimientos', permissions: ['permisoCaja'], legacyRoles: ['ADMIN'] },
    { path: '/api/conceptos', permissions: ['permisoCaja', 'permisoCostos'], legacyRoles: ['ADMIN'] },
    { path: '/api/gastos', permissions: ['permisoCaja', 'permisoCostos'], legacyRoles: ['ADMIN'] },
    { path: '/api/costos/mermas', permissions: ['permisoCostos'], legacyRoles: ['ADMIN'] },
    { path: '/api/costos/transferencias', permissions: ['permisoTransferencias'], legacyRoles: ['ADMIN'] },

    // Producción. El descuento de planificación puede ser operado también desde Stock.
    { path: '/api/produccion/pantalla-stock', permissions: ['permisoPantallaProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO', 'PRODUCCION', 'ADMIN_OPS'] },
    { path: '/api/produccion/planificacion/descontar', permissions: ['permisoProduccion', 'permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD'] },
    { path: '/api/produccion/planificacion/importar', permissions: ['permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD'] },
    { path: '/api/produccion/planificacion/manual', permissions: ['permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD'] },
    { path: '/api/produccion/planificacion', permissions: ['permisoProduccion', 'permisoLogistica'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO', 'LOGISTICA'] },
    { path: '/api/produccion', permissions: ['permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO'] },
    { path: '/api/lotes', permissions: ['permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO'] },
    { path: '/api/movimientos-producto', permissions: ['permisoProduccion', 'permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },

    // Catálogo, compras y stock.
    { path: '/api/stock-sucursales/central', permissions: ['permisoStock', 'permisoCompras'], legacyRoles: ['ADMIN'] },
    { path: '/api/stock-sucursales', permissions: ['permisoStock', 'permisoCompras'], legacyRoles: ['ADMIN'] },
    { path: '/api/compras/ordenes', permissions: ['permisoCompras'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/compras', permissions: ['permisoCompras'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/conteos-insumos', permissions: ['permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/familias-insumo', permissions: ['permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/fichas-tecnicas', permissions: ['permisoStock', 'permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/insumos', permissions: ['permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/movimientos-stock', permissions: ['permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/presentaciones', permissions: ['permisoStock', 'permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/productos', permissions: ['permisoStock', 'permisoProduccion', 'permisoPedidos'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/proveedores', permissions: ['permisoCompras'], legacyRoles: ['ADMIN', 'ADMIN_OPS'] },
    { path: '/api/stock-producto', permissions: ['permisoStock', 'permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/ubicaciones', permissions: ['permisoStock', 'permisoProduccion', 'permisoPersonal'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },

    // Métricas con una correspondencia inequívoca a un permiso.
    { path: '/api/dashboard', permissions: ['permisoDashboard'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/api/reportes/caja', permissions: ['permisoCaja', 'permisoReportes'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/costos', permissions: ['permisoCostos', 'permisoReportes'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/rrhh', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/capacidad-productiva', permissions: ['permisoReportes'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/proyeccion-capacidad', permissions: ['permisoReportes'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/planificacion-fiestas', permissions: ['permisoReportes'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/reservas-fiestas', permissions: ['permisoReportes'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/productividad-laboral/equipos', legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/productividad-laboral', permissions: ['permisoReportes'], legacyRoles: ['ADMIN'] },
    { path: '/api/reportes/whatsapp/conexiones', legacyRoles: ['ADMIN'] },
    { path: '/api/reportes', permissions: ['permisoReportes'], legacyRoles: ['ADMIN'] },

    // Clientes, pedidos e importaciones comerciales.
    { path: '/api/importar-pedidos-local', permissions: ['permisoPedidos'], legacyRoles: ['ADMIN', 'ADMIN_OPS'] },
    { path: '/api/importar-pedidos', permissions: ['permisoPedidos'], legacyRoles: ['ADMIN', 'ADMIN_OPS'] },
    { path: '/api/clientes', permissions: ['permisoClientes', 'permisoPedidos', 'permisoLogistica'], legacyRoles: ['ADMIN', 'ADMIN_OPS', 'LOGISTICA'] },
    { path: '/api/pedidos', permissions: ['permisoPedidos', 'permisoLogistica'], legacyRoles: ['ADMIN', 'ADMIN_OPS', 'LOGISTICA'] },

    // Logística y Flota son módulos independientes. Las reglas de Flota deben
    // preceder al prefijo general /logistica.
    { path: '/api/logistica/flota', permissions: ['permisoFlota'], legacyRoles: ['ADMIN', 'LOGISTICA'] },
    { path: '/api/flota', permissions: ['permisoFlota', 'permisoLogistica'], legacyRoles: ['ADMIN', 'LOGISTICA'] },
    { path: '/api/logistica/repartos', permissions: ['permisoLogistica'], legacyRoles: ['ADMIN', 'LOGISTICA'] },
    { path: '/api/logistica', permissions: ['permisoLogistica'], legacyRoles: ['ADMIN', 'LOGISTICA'] },
    { path: '/api/rutas', permissions: ['permisoLogistica'], legacyRoles: ['ADMIN', 'LOGISTICA'] },
    { path: '/api/entregas', permissions: ['permisoLogistica'], legacyRoles: ['ADMIN', 'LOGISTICA'] },

    // API de Personal/RR. HH. Estas rutas antes sólo requerían una sesión válida.
    { path: '/api/documentos-empleado', permissions: ['permisoPersonalLegajos'], legacyRoles: ['ADMIN'] },
    { path: '/api/conceptos-salariales', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/liquidaciones-finales', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/sanciones', permissions: ['permisoPersonalSanciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/horarios', permissions: ['permisoPersonalAsistencia'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/inasistencias', permissions: ['permisoPersonalAsistencia'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/asistencia-diaria', permissions: ['permisoPersonalAsistencia'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/cierres-mensuales', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/feriados-adeudados', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/horas-extras-pendientes', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/historial-salarial', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/seguimientos-semanales', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/cajas-pago', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados/movimientos-caja', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/empleados', permissions: ['permisoPersonal'], legacyRoles: ['ADMIN'] },
    { path: '/api/evaluaciones', permissions: ['permisoPersonalLegajos'], legacyRoles: ['ADMIN'] },
    { path: '/api/fichadas', permissions: ['permisoPersonalAsistencia'], legacyRoles: ['ADMIN'] },
    { path: '/api/feriados', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/licencias', permissions: ['permisoPersonalAsistencia'], legacyRoles: ['ADMIN'] },
    { path: '/api/liquidaciones', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/api/prestamos', permissions: ['permisoPersonalPrestamos'], legacyRoles: ['ADMIN'] },
    { path: '/api/puestos', permissions: ['permisoPersonalLegajos'], legacyRoles: ['ADMIN'] },
    { path: '/api/turnos', permissions: ['permisoPersonalAsistencia'], legacyRoles: ['ADMIN'] },
    { path: '/api/uniformes', legacyRoles: ['ADMIN'] },

    // Páginas protegidas existentes.
    { path: '/empleados/liquidacion-semanal', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/empleados/analytics', permissions: ['permisoPersonalLiquidaciones'], legacyRoles: ['ADMIN'] },
    { path: '/empleados/remotos', permissions: ['permisoPersonalAsistencia'], legacyRoles: ['ADMIN'] },
    { path: '/empleados', permissions: ['permisoPersonal'], legacyRoles: ['ADMIN'] },
    { path: '/produccion-v2', permissions: ['permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO'] },
    { path: '/produccion/pantalla', permissions: ['permisoPantallaProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO', 'PRODUCCION', 'ADMIN_OPS'] },
    { path: '/produccion', permissions: ['permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'OPERARIO'] },
    { path: '/productos', permissions: ['permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/insumos', permissions: ['permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/conteos-insumos', permissions: ['permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/stock-sucursales/central', permissions: ['permisoStock', 'permisoCompras'], legacyRoles: ['ADMIN'] },
    { path: '/stock-sucursales', permissions: ['permisoStock', 'permisoCompras'], legacyRoles: ['ADMIN'] },
    { path: '/compras/ordenes', permissions: ['permisoCompras'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/compras', permissions: ['permisoCompras'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/stock', permissions: ['permisoStock'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { path: '/caja', permissions: ['permisoCaja'], legacyRoles: ['ADMIN'] },
    { path: '/costos/transferencias', permissions: ['permisoTransferencias'], legacyRoles: ['ADMIN'] },
    { path: '/costos', permissions: ['permisoCostos'], legacyRoles: ['ADMIN'] },
    { path: '/proveedores', permissions: ['permisoCompras'], legacyRoles: ['ADMIN', 'ADMIN_OPS'] },
    { path: '/clientes', permissions: ['permisoClientes'], legacyRoles: ['ADMIN', 'ADMIN_OPS'] },
    { path: '/pedidos', permissions: ['permisoPedidos'], legacyRoles: ['ADMIN', 'ADMIN_OPS'] },
    { path: '/importar', permissions: ['permisoPedidos'], legacyRoles: ['ADMIN', 'ADMIN_OPS'] },
    { path: '/logistica/flota', permissions: ['permisoFlota'], legacyRoles: ['ADMIN', 'LOGISTICA'] },
    { path: '/logistica/repartos', permissions: ['permisoLogistica'], legacyRoles: ['ADMIN', 'LOGISTICA'] },
    { path: '/logistica', permissions: ['permisoLogistica'], legacyRoles: ['ADMIN', 'LOGISTICA'] },
    { path: '/reportes', permissions: ['permisoReportes'], legacyRoles: ['ADMIN'] },
]

function isPathWithin(pathname: string, prefix: string) {
    return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function getAccessRule(pathname: string): AccessRule | undefined {
    if (/^\/api\/productos\/[^/]+\/recetas-elegidos(?:\/|$)/.test(pathname)) {
        return { path: pathname, permissions: ['permisoStock', 'permisoProduccion'], legacyRoles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] }
    }
    if (/^\/api\/empleados\/[^/]+\/uniformes(?:\/|$)/.test(pathname)) {
        return { path: pathname, legacyRoles: ['ADMIN'] }
    }
    if (/^\/empleados\/[^/]+\/uniformes(?:\/|$)/.test(pathname)) {
        return { path: pathname, legacyRoles: ['ADMIN'] }
    }
    if (/^\/api\/empleados\/[^/]+\/prestamos(?:\/|$)/.test(pathname)) {
        return { path: pathname, permissions: ['permisoPersonalPrestamos'], legacyRoles: ['ADMIN'] }
    }
    return accessRules.find((rule) => isPathWithin(pathname, rule.path))
}

export function canAccessPath(pathname: string, token: AccessToken): boolean {
    if (isPathWithin(pathname, '/supervision') || isPathWithin(pathname, '/api/supervision')) return token.supervision?.activo === true
    if (token.supervision?.activo) return false
    if (token.rol === 'ADMIN') return true
    if (isPathWithin(pathname, '/mi-fichado') || isPathWithin(pathname, '/api/mi-fichado')) return true

    // El personal asignado al local necesita Caja para registrar el depósito
    // diario, aunque su rol no tenga el permiso configurado manualmente.
    if (
        token.ubicacionTipo?.toUpperCase() === 'LOCAL'
        && (isPathWithin(pathname, '/caja') || isPathWithin(pathname, '/api/caja'))
        && !isPathWithin(pathname, '/api/caja/google-sheets')
    ) {
        return true
    }

    if (token.ubicacionTipo?.toUpperCase() === 'LOCAL'
        && (pathname === '/stock-sucursales' || pathname === '/api/stock-sucursales')) return true

    const rule = getAccessRule(pathname)
    if (!rule) return true
    if (rule.permissions?.includes('permisoTransferencias')) {
        return token.permisos?.permisoTransferencias ?? (token.permisos?.permisoCostos === true)
    }

    if (rule.permissions?.some((permission) => token.permisos?.[permission] === true)) return true
    if (rule.permissions?.some(permission =>
        permisosInternosPersonal.has(permission)
        && token.permisos?.[permission] === undefined
        && token.permisos?.permisoPersonal === true
    )) return true

    // Los nombres históricos sólo son un respaldo para cuentas que todavía no
    // están vinculadas a un RolEmpleado. Cuando existe un mapa de permisos, las
    // casillas configuradas son la fuente de verdad y también deben poder revocar.
    if (rule.permissions && token.permisos != null) return false

    return rule.legacyRoles?.includes(token.rol || '') === true
}
