import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calcularInsumosSemanalesFiestas, sumarCostos } from './insumos-reservas-fiestas'
import { calcularReporteReservasFiestas } from './reporte-reservas-fiestas'
import type { RegistroReservaCandidata } from './reservas-fiestas'

const pedido = (id: string, cambios: Partial<RegistroReservaCandidata> = {}) => ({
    origen: 'Pedidos_online', id, fechaEntregaDia: '2026-12-24', modalidad: 'Retiro', ubicacion: 'Local 1',
    estado: 'Pendiente', duplicado: false, conflicto: false,
    producto: '1x 48 Jamón y Queso + 1x 24 Surtidos Elegidos', cantidad: '2',
    observaciones: 'RESERVA FIESTAS\nSabores (24): 8x Salame, 16x Tomate', ...cambios,
}) as RegistroReservaCandidata

const filtros = { desde: '2026-12-21', hasta: '2026-12-31' }

test('estima insumos de reservas pendientes por semana, incluso sin precio', () => {
    const reporte = calcularReporteReservasFiestas([
        pedido('1'), pedido('2', { fechaEntregaDia: '2026-12-31' }),
        pedido('3', { estado: 'Cancelado' }),
    ], filtros)
    const insumo = { nombre: 'Tomate', unidadMedida: 'kg', precioUnitario: 0 }
    const semanas = calcularInsumosSemanalesFiestas(reporte, [{
        id: 'ele', nombre: 'Elegidos', codigoInterno: 'ELE', presentaciones: [], fichasTecnicas: [],
        recetasElegidos: [{ alcance: 'sabor', cantidad: 0.5, merma: 0, insumoId: 'tomate',
            variante: { codigo: 'tom' }, presentacion: null, insumo }],
    }])
    assert.deepEqual(semanas.map(s => [s.desde, s.hasta, s.insumos[0]?.cantidad]), [
        ['2026-12-21', '2026-12-27', 1], ['2026-12-28', '2026-12-31', 1],
    ])
    assert.ok(semanas[0].pendientes.some(motivo => motivo.includes('empaque')))
    assert.equal(sumarCostos(semanas), null)
    assert.ok(semanas[0].pendientes.some(m => m.includes('Sin precio')))
})

test('suma por semana el costo de las planchas con merma y conserva el subtotal con fichas pendientes', () => {
    const reporte = calcularReporteReservasFiestas([pedido('1'), pedido('2', { fechaEntregaDia: '2026-12-31' })], filtros)
    const semanas = calcularInsumosSemanalesFiestas(reporte, [{
        id: 'ele', nombre: 'Elegidos', codigoInterno: 'ELE', presentaciones: [], fichasTecnicas: [],
        recetasElegidos: [{ alcance: 'sabor', cantidad: 0.5, merma: 20, insumoId: 'tomate',
            variante: { codigo: 'tom' }, presentacion: null, insumo: { nombre: 'Tomate', unidadMedida: 'kg', precioUnitario: 100 } }],
    }])
    assert.deepEqual(semanas.map(s => s.costo), [125,125])
    assert.equal(sumarCostos(semanas), 250)
})

test('cuenta reservas pendientes, paquetes y planchas por sabor sin depender del precio', () => {
    const r = calcularReporteReservasFiestas([pedido('1')], filtros)
    assert.deepEqual(r.resumen, { pedidos: 1, paquetes: 2, planchas: 9, estandar: 1, personalizados: 1,
        premiumPlanchas: 1, comunesPlanchas: 2, sinDesglose: 0, incidencias: 0 })
    assert.deepEqual(r.porPaquete.map(x => [x.nombre, x.paquetes]), [['48 Jamón y Queso', 1], ['Elegidos x24', 1]])
    assert.deepEqual(r.porDiaPaquete.map(x => [x.fecha, x.nombre, x.paquetes, x.planchas]), [
        ['2026-12-24', '48 Jamón y Queso', 1, 6], ['2026-12-24', 'Elegidos x24', 1, 3],
    ])
    assert.deepEqual(r.porSabor.map(x => [x.nombre, x.planchas]), [['Tomate', 2], ['Salame', 1]])
    assert.deepEqual(r.porDiaSabor.map(x => [x.fecha, x.nombre, x.planchas]), [['2026-12-24', 'Tomate', 2], ['2026-12-24', 'Salame', 1]])
    const conPremium = calcularReporteReservasFiestas([pedido('1')], { ...filtros, tipo: 'premium' })
    assert.deepEqual([conPremium.porDia[0].comunes, conPremium.porDia[0].premium], [2, 1])
})

test('los filtros por fecha, estado, ubicación y tipo se aplican antes de sumar', () => {
    const registros = [pedido('1'), pedido('2', { fechaEntregaDia: '2026-12-31', ubicacion: 'Villa Elisa' }), pedido('3', { estado: 'Cancelado' })]
    const r = calcularReporteReservasFiestas(registros, { desde: '2026-12-24', hasta: '2026-12-24', ubicacion: 'Local 1', estado: 'Pendiente', tipo: 'estandar' })
    assert.equal(r.resumen.paquetes, 1)
    assert.equal(r.resumen.planchas, 6)
    assert.equal(r.resumen.personalizados, 0)
    assert.equal(r.porSabor.length, 0)
})

test('mantiene el volumen personalizado sin sabores y señala pedidos ambiguos', () => {
    const r = calcularReporteReservasFiestas([
        pedido('1', { observaciones: 'RESERVA FIESTAS' }),
        pedido('2', { duplicado: true }),
        pedido('3', { cantidad: '99' }),
    ], filtros)
    assert.equal(r.resumen.paquetes, 2)
    assert.equal(r.resumen.sinDesglose, 3)
    assert.equal(r.resumen.incidencias, 3)
})

test('incluye el 25 de diciembre si el Sheet contiene un pedido para esa fecha', () => {
    const r = calcularReporteReservasFiestas([pedido('1', { fechaEntregaDia: '2026-12-25' })], filtros)
    assert.equal(r.resumen.paquetes, 2)
    assert.equal(r.porDia[0].fecha, '2026-12-25')
})

test('cuenta Box Premium del PDV y desglosa sus sabores', () => {
    const r = calcularReporteReservasFiestas([pedido('1', {
        producto: '1x 48 Surtidos Clásicos + 1x Box Premium (24)', cantidad: '72',
        observaciones: 'RESERVA FIESTAS\nCombos:\n- 1x Box Surtidos Premium (24 u.)\n  8 Jamón Crudo - 8 Roquefort - 8 Palmito',
    })], filtros)
    assert.equal(r.resumen.paquetes, 2)
    assert.equal(r.resumen.planchas, 9)
    assert.equal(r.resumen.premiumPlanchas, 3)
    assert.equal(r.resumen.sinDesglose, 0)
    assert.deepEqual(r.porPaquete.map(x => x.nombre), ['48 Clásicos', 'Box Premium x24'])
})

test('un Box con sabores incompletos conserva su volumen y muestra lo faltante', () => {
    const r = calcularReporteReservasFiestas([pedido('1', {
        producto: '1x Box Premium (32)', cantidad: '32',
        observaciones: 'RESERVA FIESTAS\n- 1x Box Surtidos Premium (32 u.)\n  16 Jamón Crudo - 8 Salame',
    })], filtros)
    assert.equal(r.resumen.paquetes, 1)
    assert.equal(r.resumen.premiumPlanchas, 3)
    assert.equal(r.resumen.sinDesglose, 1)
    assert.equal(r.resumen.incidencias, 1)
    assert.deepEqual([r.porDia[0].premium, r.porDia[0].sinDesglose], [3, 1])
})

test('excluye pedidos comunes aunque compartan la fecha', () => {
    const r = calcularReporteReservasFiestas([pedido('1', { observaciones: 'Turno: Mañana' })], filtros)
    assert.equal(r.resumen.pedidos, 0)
})

test('el filtro Premium no suma otro personalizado del mismo pedido', () => {
    const registro = pedido('1', {
        producto: '1x Box Premium (8) + 1x 8 Surtidos Elegidos', cantidad: '16',
        observaciones: 'RESERVA FIESTAS\nSabores (8): 8x Tomate\n- 1x Box Surtidos Premium (8 u.)\n  8 Salame',
    })
    const premium = calcularReporteReservasFiestas([registro], { ...filtros, tipo: 'premium' })
    const comun = calcularReporteReservasFiestas([registro], { ...filtros, tipo: 'comun' })
    assert.equal(premium.resumen.paquetes, 1)
    assert.equal(premium.resumen.premiumPlanchas, 1)
    assert.equal(comun.resumen.paquetes, 1)
    assert.equal(comun.resumen.comunesPlanchas, 1)
})

test('el mismo sabor en días distintos figura en dos filas y suma pedidos del mismo día', () => {
    const r = calcularReporteReservasFiestas([
        pedido('1'),
        pedido('2'),
        pedido('3', { fechaEntregaDia: '2026-12-31' }),
    ], filtros)
    assert.deepEqual(r.porDiaSabor.filter(x => x.codigo === 'salame').map(x => [x.fecha, x.planchas]), [
        ['2026-12-24', 2], ['2026-12-31', 1],
    ])
})

test('una presentación estándar agrupa el total y conserva el detalle diario', () => {
    const r = calcularReporteReservasFiestas([
        pedido('1', { producto: '1x 48 Jamón y Queso', cantidad: '48' }),
        pedido('2', { producto: '2x 48 Jamón y Queso', cantidad: '96' }),
        pedido('3', { fechaEntregaDia: '2026-12-31', producto: '1x 48 Jamón y Queso', cantidad: '48' }),
    ], filtros)
    assert.deepEqual([r.porPaquete[0].paquetes, r.porPaquete[0].planchas], [4, 24])
    assert.deepEqual(r.porDiaPaquete.map(x => [x.fecha, x.paquetes, x.planchas]), [
        ['2026-12-24', 3, 18], ['2026-12-31', 1, 6],
    ])
})

test('separa paquetes y sabores por Villa Elisa y Gutiérrez sin perder totales', () => {
    const r = calcularReporteReservasFiestas([
        pedido('1'),
        pedido('2', { ubicacion: 'Villa Elisa' }),
        pedido('3', { ubicacion: 'Local Gutierrez', fechaEntregaDia: '2026-12-31' }),
    ], filtros)
    const jyq = r.porPaquete.find(x => x.nombre === '48 Jamón y Queso')!
    const salame = r.porSabor.find(x => x.codigo === 'salame')!
    assert.deepEqual([jyq.paquetes, jyq.gutierrez, jyq.villaElisa], [3, 2, 1])
    assert.deepEqual([salame.planchas, salame.gutierrez, salame.villaElisa], [3, 2, 1])
    assert.deepEqual(r.porDiaPaquete.filter(x => x.nombre === jyq.nombre).map(x => [x.fecha, x.ubicacion, x.paquetes]), [
        ['2026-12-24', 'Gutiérrez', 1], ['2026-12-24', 'Villa Elisa', 1], ['2026-12-31', 'Gutiérrez', 1],
    ])
    assert.deepEqual(r.porDiaSabor.filter(x => x.codigo === salame.codigo).map(x => [x.fecha, x.ubicacion, x.planchas]), [
        ['2026-12-24', 'Gutiérrez', 1], ['2026-12-24', 'Villa Elisa', 1], ['2026-12-31', 'Gutiérrez', 1],
    ])
})
