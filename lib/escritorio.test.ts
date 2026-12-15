import test from 'node:test'
import assert from 'node:assert/strict'
import { ajustar, anclar, buscar, disponibles, distribuir, modulos, moduloPara, tituloVentana } from './escritorio'

test('respeta permisos, denegaciones individuales y Caja de locales', () => {
    assert.equal(new Set(modulos.map(m => m.ruta)).size, 29)
    assert.equal(disponibles({ rol: 'ADMIN' }).length, 28)
    assert.equal(disponibles({ rol: 'ADMIN', ubicacionTipo: 'LOCAL' }).length, 29)
    assert.deepEqual(disponibles({ rol: 'ADMIN_OPS', permisos: {} }), [])
    assert.deepEqual(disponibles({ ubicacionTipo: 'LOCAL', permisos: { permisoCostos: true } })
        .map(m => m.ruta), ['/costos/transferencias', '/stock-sucursales', '/costos', '/costos/mermas', '/costos/categorias', '/caja'])
})

test('producción distingue consulta, operación y roles históricos', () => {
    const permisos = { permisoProduccion: true, permisoPantallaProduccion: true }
    const local = disponibles({ ubicacionTipo: 'LOCAL', permisos })
    assert.deepEqual(local.filter(m => m.grupo === 5).map(m => m.ruta), ['/produccion/pantalla'])
    assert.equal(disponibles({ permisos }).length, 4)
    assert.deepEqual(disponibles({ rol: 'OPERARIO' }).map(m => m.ruta), ['/produccion', '/produccion/pantalla'])
    assert.equal(disponibles({ permisos: { permisoProduccion: true } }).some(m => m.ruta === '/produccion/pantalla'), false)
})

test('los seis reportes requieren su permiso específico', () => {
    const reportes = disponibles({ permisos: { permisoReportes: true } })
    assert.equal(reportes.length, 6)
    assert.ok(reportes.every(m => m.ruta.startsWith('/reportes')))
    assert.equal(moduloPara('/reportes/whatsapp', disponibles({ permisos: { permisoClientes: true } })), undefined)
})

test('ventas separa Clientes de Pedidos e Importar y respeta excepciones', () => {
    assert.deepEqual(disponibles({ permisos: { permisoPedidos: true } }).map(m => m.ruta), ['/pedidos', '/importar'])
    assert.deepEqual(disponibles({ rol: 'ADMIN_OPS', permisos: { permisoClientes: true, permisoPedidos: false } })
        .map(m => m.ruta), ['/clientes'])
})

test('Repartos y Flota respetan permisos independientes y rutas habilitadas', () => {
    const logistica = disponibles({ rol: 'LOGISTICA', permisos: { permisoLogistica: true, permisoFlota: false } })
    const flota = disponibles({ permisos: { permisoFlota: true } })
    assert.deepEqual(logistica.map(m => m.ruta), ['/logistica', '/logistica/repartos'])
    assert.deepEqual(flota.map(m => m.ruta), ['/logistica/flota'])
    for (const detalle of ['asignacion', 'gastos?vehiculoId=abc', 'vehiculos', 'vehiculos/abc-1']) {
        const ruta = '/logistica/flota/' + detalle
        assert.equal(moduloPara(ruta, logistica), undefined)
        assert.equal(moduloPara(ruta, flota)?.nombre, 'Flota')
        assert.notEqual(tituloVentana(ruta, 'Flota'), 'Flota')
    }
    const admin = disponibles({ rol: 'ADMIN' })
    for (const ruta of ['/logistica/rutas', '/logistica/flota/privado', '/api/logistica/repartos?formato=csv', '/pedidos-online-excel']) {
        assert.equal(moduloPara(ruta, admin), undefined)
    }
})

test('las fichas se abren sólo desde módulos habilitados', () => {
    const compras = disponibles({ permisos: { permisoCompras: true } })
    assert.equal(moduloPara('/compras/ordenes/123?ver=1', compras)?.ruta, '/compras/ordenes')
    assert.equal(moduloPara('/proveedores/456', compras)?.ruta, '/proveedores')
    assert.equal(moduloPara('/productos/123', compras), undefined)
    assert.equal(moduloPara('/compras/privado', compras), undefined)
    assert.equal(moduloPara('/stock-sucursales', compras), undefined)
    assert.ok(moduloPara('/stock-sucursales/central', compras))
    assert.ok(buscar('Órdenes de compra', ' ordenes '))
})

test('ajuste al borde superior y a cada mitad del escritorio', () => {
    const area = { width: 900, height: 600 }
    assert.deepEqual(anclar(area, 400, 4), { max: true })
    assert.deepEqual(anclar(area, 8, 40), { mosaico: { indice: 0, total: 2 } })
    assert.deepEqual(anclar(area, 896, 40), { mosaico: { indice: 1, total: 2 } })
    assert.equal(anclar(area, 160, 80), null)
})

test('tres transferencias y caja ocupan cuatro cuadrantes independientes', () => {
    const area = { width: 1200, height: 800 }
    const rects = Array.from({ length: 4 }, (_, i) => distribuir(area, i, 4, true))
    assert.deepEqual(rects.map(r => [r.left, r.top]), [[0,0], [600,0], [0,400], [600,400]])
    for (const r of rects) assert.deepEqual(ajustar(r, area), r)
})

test('al reducir la pantalla se puede seguir alcanzando la barra de título', () => {
    const area = { width: 510, height: 360 }
    assert.deepEqual(ajustar({ left: 900, top: -5, width: 700, height: 400 }, area),
        { ...area, left: 0, top: 0 })
})
