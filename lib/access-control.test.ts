import assert from 'node:assert/strict'
import test from 'node:test'
import { canAccessPath, getAccessRule } from './access-control'

test('Transferencias admite excepción individual en página y API', () => {
    for (const path of ['/costos/transferencias', '/api/costos/transferencias']) {
        assert.equal(getAccessRule(path)?.path, path)
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoTransferencias: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoTransferencias: false, permisoCostos: true } }), false)
        assert.equal(canAccessPath(path, { permisos: { permisoCostos: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoStock: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('Voz del cliente restringe cada área y API a su permiso específico', () => {
    const casos = [
        ['/voz-cliente/resenas', '/api/voz-cliente/opiniones', 'permisoVozVer'],
        ['/voz-cliente/casos', '/api/voz-cliente/casos', 'permisoVozCasos'],
        ['/voz-cliente/oportunidades', '/api/voz-cliente/oportunidades', 'permisoVozOportunidades'],
        ['/voz-cliente/resumen', '/api/voz-cliente/resumen', 'permisoVozEstadisticas'],
        ['/voz-cliente/invitaciones', '/api/voz-cliente/invitaciones', 'permisoVozInvitaciones'],
        ['/voz-cliente/configuracion', '/api/voz-cliente/configuracion', 'permisoVozConfiguracion'],
    ] as const
    for (const [pagina, api, permiso] of casos) {
        for (const ruta of [pagina, api]) {
            assert.equal(canAccessPath(ruta, { rol: 'ADMIN' }), true)
            assert.equal(canAccessPath(ruta, { permisos: { [permiso]: true } }), true)
            assert.equal(canAccessPath(ruta, { permisos: { permisoVozVer: permiso !== 'permisoVozVer' } }), false)
            assert.equal(canAccessPath(ruta, {}), false)
        }
    }
})

test('el fichado personal no hereda el permiso de RR. HH.', () => {
    for (const path of ['/mi-fichado', '/api/mi-fichado']) {
        assert.equal(canAccessPath(path, { rol: 'OPERARIO', permisos: {} }), true)
        assert.equal(getAccessRule(path)?.path, path)
    }
    assert.equal(canAccessPath('/api/fichadas', { rol: 'OPERARIO', permisos: {} }), false)
})

test('la vista de trabajadores remotos exige acceso a Personal en página y API', () => {
    for (const path of ['/empleados/remotos', '/api/empleados/remotos']) {
        assert.equal(getAccessRule(path)?.path, path)
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { rol: 'ADMIN_OPS', permisos: { permisoPersonal: true } }), true)
        assert.equal(canAccessPath(path, { rol: 'OPERARIO', permisos: { permisoProduccion: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('la liquidación semanal como página exige acceso a Personal', () => {
    const path = '/empleados/liquidacion-semanal'
    assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath(path, { rol: 'ADMIN_OPS', permisos: { permisoPersonal: true } }), true)
    assert.equal(canAccessPath(path, { rol: 'OPERARIO', permisos: { permisoProduccion: true } }), false)
    assert.equal(canAccessPath(path, {}), false)
})

test('postulaciones internas exigen permisoPersonal', () => {
    for (const path of ['/postulaciones', '/api/postulaciones', '/api/postulaciones/abc']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoPersonal: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoPedidos: true } }), false)
    }
})

test('evaluaciones de candidatos exigen permisoPersonal en página y API', () => {
    for (const path of ['/evaluaciones-candidatos', '/api/evaluaciones-candidatos', '/api/evaluaciones-candidatos/abc/invitaciones']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoPersonal: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoPedidos: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('WhatsApp exige Reportes y sólo ADMIN administra las conexiones', () => {
    for (const path of ['/reportes/whatsapp', '/api/reportes/whatsapp']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
        assert.equal(canAccessPath(path, {}), false)
    }
    for (const path of ['/api/reportes/whatsapp/conexiones', '/api/reportes/whatsapp/conexiones/pc']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), false)
    }
})

test('pedidos de local exige permiso de Reportes en página y API', () => {
    for (const path of ['/reportes/pedidos-local', '/api/reportes/pedidos-local']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoCaja: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})
test('pedidos online exige permiso de Reportes en página y API', () => {
    for (const path of ['/reportes/pedidos-online', '/api/reportes/pedidos-online']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoCaja: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})
test('pedidos conjuntos exige permiso de Reportes en página y API', () => {
    for (const path of ['/reportes/pedidos-conjunto', '/api/reportes/pedidos-conjunto']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoCaja: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('repartos del Sheet exige permiso de Logística en página y API', () => {
    for (const path of ['/logistica/repartos', '/api/logistica/repartos']) {
        assert.equal(getAccessRule(path)?.path, path)
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoLogistica: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoFlota: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('consumo de pedidos y ganancia exigen permiso de Reportes', () => {
    for (const path of ['/api/reportes/consumo-pedidos', '/api/reportes/product-mix-comparacion', '/api/reportes/rentabilidad']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoCaja: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('costos de producción exige permiso de Reportes', () => {
    const path = '/api/reportes/costos-produccion'
    assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
    assert.equal(canAccessPath(path, { permisos: { permisoProduccion: true } }), false)
    assert.equal(canAccessPath(path, {}), false)
})

test('capacidad productiva exige permiso de Reportes', () => {
    const path = '/api/reportes/capacidad-productiva'
    assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
    assert.equal(canAccessPath(path, { permisos: { permisoProduccion: true } }), false)
    assert.equal(canAccessPath(path, {}), false)
})

test('planificación de fiestas exige permiso de Reportes', () => {
    for (const path of ['/api/reportes/planificacion-fiestas', '/api/reportes/planificacion-fiestas/reservas', '/api/reportes/planificacion-fiestas/planes']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoProduccion: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('reservas de fiestas exige permiso de Reportes en página y API', () => {
    for (const path of ['/reportes/reservas-fiestas', '/api/reportes/reservas-fiestas']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoProduccion: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('control de insumos exige permiso de Reportes', () => {
    const path = '/api/reportes/conciliacion-insumos'
    assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath(path, { permisos: { permisoReportes: true } }), true)
    assert.equal(canAccessPath(path, { permisos: { permisoStock: true } }), false)
    assert.equal(canAccessPath(path, {}), false)
})

test('las recetas de Elegidos se reservan a Stock o Producción', () => {
    const path = '/api/productos/ele/recetas-elegidos'
    assert.equal(canAccessPath(path, { permisos: { permisoStock: true } }), true)
    assert.equal(canAccessPath(path, { permisos: { permisoProduccion: true } }), true)
    assert.equal(canAccessPath(path, { permisos: { permisoPedidos: true } }), false)
    assert.equal(canAccessPath(path, {}), false)
})
test('planificar horarios requiere acceso a Personal', () => {
    assert.equal(canAccessPath('/api/empleados/horarios', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/api/empleados/horarios', { rol: 'ADMIN_OPS', permisos: { permisoPersonal: true } }), true)
    assert.equal(canAccessPath('/api/empleados/horarios', { rol: 'OPERARIO', permisos: { permisoProduccion: true } }), false)
})

test('la conciliación por reporte de MP es exclusiva de ADMIN', () => {
    assert.equal(canAccessPath('/api/mercadopago/reporte', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/api/mercadopago/reporte', { rol: 'OPERARIO', permisos: { permisoCaja: true } }), false)
    assert.equal(canAccessPath('/api/mercadopago/reporte', {}), false)
})

test('el diagnóstico de MP exige ADMIN aunque exista permisoCaja', () => {
    assert.equal(canAccessPath('/api/mercadopago/diagnostico', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/api/mercadopago/diagnostico', { rol: 'OPERARIO', permisos: { permisoCaja: true } }), false)
    assert.equal(canAccessPath('/api/mercadopago/diagnostico', {}), false)
})

test('sólo ADMIN puede sincronizar egresos de Mercado Pago', () => {
    const path = '/api/mercadopago/sincronizar'
    assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath(path, { rol: 'OPERARIO', permisos: { permisoCaja: true } }), false)
    assert.equal(canAccessPath(path, {}), false)
})

test('la administración de sedes está reservada a ADMIN', () => {
    for (const path of ['/sedes', '/api/sedes']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { rol: 'ADMIN_OPS', permisos: { permisoStock: true, permisoPersonal: true, permisoProduccion: true } }), false)
        assert.equal(canAccessPath(path, { rol: 'OPERARIO', ubicacionTipo: 'LOCAL' }), false)
        assert.equal(canAccessPath(path, {}), false)
    }

    for (const path of ['/cajas/google-sheets', '/api/caja/google-sheets']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { rol: 'LOCAL', ubicacionTipo: 'LOCAL', permisos: { permisoCaja: true } }), false)
    }
})

test('la administración de la sincronización con Excel exige ADMIN', () => {
    for (const path of ['/pedidos-online-excel', '/api/pedidos-online-excel']) {
        assert.equal(canAccessPath(path, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(path, { rol: 'ADMIN_OPS', permisos: { permisoPedidos: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
})

test('el reporte de sucursal permite al local cargar sólo su panel y reserva la bandeja central', () => {
    const local = { rol: 'LOCAL', ubicacionTipo: 'LOCAL', permisos: { permisoCaja: true } }
    for (const path of ['/stock-sucursales', '/api/stock-sucursales']) assert.equal(canAccessPath(path, local), true)
    for (const path of ['/stock-sucursales/central', '/api/stock-sucursales/central']) {
        assert.equal(canAccessPath(path, local), false)
        assert.equal(canAccessPath(path, { permisos: { permisoCompras: true } }), true)
        assert.equal(canAccessPath(path, { permisos: { permisoStock: true } }), true)
    }
    assert.equal(canAccessPath('/api/insumos', local), false)
    assert.equal(canAccessPath('/api/conteos-insumos', local), false)
    assert.equal(canAccessPath('/stock-sucursales', { rol: 'LOCAL', ubicacionTipo: 'FABRICA' }), false)
})

test('ADMIN puede acceder a cualquier ruta protegida', () => {
    assert.equal(canAccessPath('/api/empleados/roles', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/api/uniformes/stock', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/api/uniformes/configuracion', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/api/empleados/abc/uniformes/entregas', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/api/empleados/abc/uniformes/constancia', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/empleados/abc/uniformes/imprimir', { rol: 'ADMIN' }), true)
    assert.equal(canAccessPath('/empleados/abc/uniformes/imprimir/xyz', { rol: 'ADMIN' }), true)
})

test('permisoPersonal habilita las API de RR. HH.', () => {
    const token = { rol: 'OPERARIO', permisos: { permisoPersonal: true } }
    assert.equal(canAccessPath('/api/empleados/abc', token), true)
    assert.equal(canAccessPath('/api/documentos-empleado', token), true)
    assert.equal(canAccessPath('/api/liquidaciones/final', token), true)
    assert.equal(canAccessPath('/api/uniformes/stock', token), false)
    assert.equal(canAccessPath('/api/uniformes/configuracion', token), false)
    assert.equal(canAccessPath('/api/empleados/abc/uniformes/entregas', token), false)
    assert.equal(canAccessPath('/api/empleados/abc/uniformes/constancia', token), false)
    assert.equal(canAccessPath('/empleados/abc/uniformes/imprimir', token), false)
    assert.equal(canAccessPath('/empleados/abc/uniformes/imprimir/xyz', token), false)
})

test('una sesión sin permisoPersonal no puede invocar RR. HH.', () => {
    const token = { rol: 'OPERARIO', permisos: { permisoProduccion: true } }
    assert.equal(canAccessPath('/api/empleados', token), false)
    assert.equal(canAccessPath('/api/reportes/rrhh', token), false)
    assert.equal(canAccessPath('/api/uniformes/stock', token), false)
})

test('los módulos internos de Personal quedan aislados entre sí', () => {
    const liquidaciones = { permisos: {
        permisoPersonal: true,
        permisoPersonalLegajos: false,
        permisoPersonalAsistencia: false,
        permisoPersonalLiquidaciones: true,
        permisoPersonalPrestamos: false,
        permisoPersonalSanciones: false,
        permisoPersonalSeleccion: false,
    } }
    assert.equal(canAccessPath('/empleados', liquidaciones), true)
    assert.equal(canAccessPath('/empleados/liquidacion-semanal', liquidaciones), true)
    assert.equal(canAccessPath('/api/liquidaciones', liquidaciones), true)
    assert.equal(canAccessPath('/api/fichadas', liquidaciones), false)
    assert.equal(canAccessPath('/api/empleados/abc/prestamos', liquidaciones), false)
    assert.equal(canAccessPath('/api/empleados/sanciones', liquidaciones), false)
})

test('Legajos puede consultar roles y sus escrituras siguen validadas dentro de la API', () => {
    const token = { rol: 'ADMIN_OPS', permisos: { permisoPersonal: true } }
    assert.equal(canAccessPath('/api/empleados/roles', token), true)
    assert.equal(canAccessPath('/api/empleados/roles', { permisos: { permisoPersonalLegajos: false } }), false)
})

test('las APIs internas del CRM exigen permisos de Atención', () => {
    assert.equal(
        canAccessPath('/api/internal/crm/customers/resolve', { rol: 'ATENCION', permisos: { permisoAtencion: true } }),
        true,
    )
    assert.equal(
        canAccessPath('/api/internal/crm/customers/resolve', { rol: 'OPERARIO', permisos: { permisoProduccion: true } }),
        false,
    )
})

test('la coincidencia usa límites de segmento y no prefijos parciales', () => {
    assert.equal(getAccessRule('/api/empleados-malicioso'), undefined)
    assert.equal(getAccessRule('/productos-copia'), undefined)
})

test('una ruta aún no clasificada conserva el comportamiento actual', () => {
    assert.equal(canAccessPath('/api/realtime/events', { rol: 'OPERARIO' }), true)
})

test('Caja queda aislada de usuarios con otros permisos', () => {
    assert.equal(
        canAccessPath('/api/caja/saldos', { rol: 'OPERARIO', permisos: { permisoProduccion: true } }),
        false
    )
    assert.equal(
        canAccessPath('/api/caja/saldos', { rol: 'OPERARIO', permisos: { permisoCaja: true } }),
        true
    )
})

test('permisoCompras habilita compras y proveedores sin abrir Caja', () => {
    const token = { rol: 'COMPRAS', permisos: { permisoCompras: true } }
    assert.equal(canAccessPath('/compras', token), true)
    assert.equal(canAccessPath('/api/compras/cuenta-corriente', token), true)
    for (const path of ['/compras/ordenes', '/compras/ordenes/orden-1', '/api/compras/ordenes', '/api/compras/ordenes/catalogo', '/api/compras/ordenes/orden-1']) {
        assert.equal(canAccessPath(path, token), true)
        assert.equal(canAccessPath(path, { permisos: { permisoStock: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
    assert.equal(canAccessPath('/proveedores', token), true)
    assert.equal(canAccessPath('/api/proveedores', token), true)
    for (const path of ['/proveedores/proveedor-1', '/api/proveedores/proveedor-1']) {
        assert.equal(canAccessPath(path, token), true)
        assert.equal(canAccessPath(path, { permisos: { permisoCaja: true } }), false)
        assert.equal(canAccessPath(path, {}), false)
    }
    assert.equal(canAccessPath('/caja', token), false)
})

test('el personal del LOCAL accede a Caja sin un permiso manual', () => {
    const token = {
        rol: 'OPERARIO',
        ubicacionTipo: 'LOCAL',
        permisos: { permisoProduccion: true },
    }

    assert.equal(canAccessPath('/caja', token), true)
    assert.equal(canAccessPath('/api/caja/config-deposito', token), true)
    assert.equal(canAccessPath('/costos', token), false)
})

test('la ubicación FABRICA no habilita Caja automáticamente', () => {
    assert.equal(
        canAccessPath('/caja', { rol: 'OPERARIO', ubicacionTipo: 'FABRICA', permisos: { permisoProduccion: true } }),
        false,
    )
})

test('Compras puede listar cajas de pago sin habilitar la administración de Caja', () => {
    const token = { rol: 'ADMIN_OPS', permisos: { permisoCompras: true } }
    assert.equal(canAccessPath('/api/compras/cajas', token), true)
    assert.equal(canAccessPath('/api/caja/saldos', token), false)
})

test('las mermas de Costos requieren permisoCostos', () => {
    assert.equal(
        canAccessPath('/api/costos/mermas', { rol: 'OPERARIO', permisos: { permisoCostos: true } }),
        true
    )
    assert.equal(
        canAccessPath('/api/costos/mermas', { rol: 'OPERARIO', permisos: { permisoStock: true } }),
        false
    )
})

test('las operaciones compartidas aceptan cualquiera de sus permisos válidos', () => {
    assert.equal(
        canAccessPath('/api/produccion/planificacion/descontar', { permisos: { permisoStock: true } }),
        true
    )
    assert.equal(
        canAccessPath('/api/productos', { permisos: { permisoProduccion: true } }),
        true
    )
})

test('endpoints administrativos no admiten permisos dinámicos', () => {
    assert.equal(
        canAccessPath('/api/admin/geocode-all', { rol: 'ADMIN_OPS', permisos: { permisoStock: true } }),
        false
    )
})

test('la entrega masiva de pedidos queda limitada a administración operativa', () => {
    assert.equal(canAccessPath('/api/pedidos/entregar-masivo', { rol: 'ADMIN_OPS' }), true)
    assert.equal(
        canAccessPath('/api/pedidos/entregar-masivo', { rol: 'OPERARIO', permisos: { permisoStock: true } }),
        false,
    )
})

test('Logística accede sólo a los directorios operativos mínimos', () => {
    const token = { rol: 'LOGISTICA' }
    assert.equal(canAccessPath('/api/operaciones/empleados', token), true)
    assert.equal(canAccessPath('/api/operaciones/ubicaciones', token), true)
    assert.equal(canAccessPath('/api/empleados', token), false)
    assert.equal(canAccessPath('/api/ubicaciones', token), false)
})

test('los roles completos siguen reservados a ADMIN', () => {
    const produccion = { rol: 'OPERARIO', permisos: { permisoProduccion: true } }
    assert.equal(canAccessPath('/api/operaciones/roles', produccion), true)
    assert.equal(canAccessPath('/api/empleados/roles', produccion), false)
})

test('Flota habilita vehículos, asignaciones y gastos sin abrir Logística', () => {
    const token = { rol: 'MECANICO', permisos: { permisoFlota: true } }
    assert.equal(canAccessPath('/logistica/flota/gastos', token), true)
    assert.equal(canAccessPath('/api/flota/vehiculos', token), true)
    assert.equal(canAccessPath('/api/logistica/flota/gastos', token), true)
    assert.equal(canAccessPath('/api/reportes/categorias', token), true)
    assert.equal(canAccessPath('/logistica/rutas', token), false)
    assert.equal(canAccessPath('/api/rutas', token), false)
})

test('Logística habilita rutas y entregas sin conceder gestión de Flota', () => {
    const token = { rol: 'DESPACHO', permisos: { permisoLogistica: true } }
    assert.equal(canAccessPath('/logistica/rutas', token), true)
    assert.equal(canAccessPath('/api/rutas/auto-assign', token), true)
    assert.equal(canAccessPath('/api/entregas/abc', token), true)
    assert.equal(canAccessPath('/logistica/flota/gastos', token), false)
    assert.equal(canAccessPath('/api/logistica/flota/gastos', token), false)
})

test('Clientes y Pedidos se pueden asignar de forma independiente', () => {
    const clientes = { permisos: { permisoClientes: true } }
    const pedidos = { permisos: { permisoPedidos: true } }
    assert.equal(canAccessPath('/clientes', clientes), true)
    assert.equal(canAccessPath('/pedidos', clientes), false)
    assert.equal(canAccessPath('/pedidos', pedidos), true)
    assert.equal(canAccessPath('/importar', pedidos), true)
    assert.equal(canAccessPath('/api/importar-pedidos/preview', pedidos), true)
})

test('Reportes habilita la página y sus fuentes de datos', () => {
    const token = { permisos: { permisoReportes: true } }
    assert.equal(canAccessPath('/reportes', token), true)
    assert.equal(canAccessPath('/api/reportes/rentabilidad', token), true)
    assert.equal(canAccessPath('/api/reportes/caja', token), true)
})

test('los permisos dinámicos pueden revocar accesos de nombres históricos', () => {
    assert.equal(canAccessPath('/logistica', { rol: 'LOGISTICA', permisos: { permisoLogistica: false } }), false)
    assert.equal(canAccessPath('/compras', { rol: 'ADMIN_OPS', permisos: { permisoCompras: false } }), false)
})

test('el respaldo por nombre histórico se conserva para cuentas aún no vinculadas', () => {
    assert.equal(canAccessPath('/logistica', { rol: 'LOGISTICA', permisos: null }), true)
    assert.equal(canAccessPath('/compras', { rol: 'ADMIN_OPS' }), true)
})
