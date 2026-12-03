import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizarReservasCandidatasFiestas, type RegistroReservaCandidata } from './reservas-fiestas'

const pedido = (cambios: Partial<RegistroReservaCandidata> = {}) => ({ origen: 'Pedidos_online', id: '123', fechaEntregaDia: '2026-12-24', modalidad: 'Retiro', ubicacion: 'Local 1', estado: 'Preparando', duplicado: false, conflicto: false,
    producto: '1x 48 Jamón y Queso + 1x 24 Surtidos Elegidos', cantidad: '2', observaciones: 'Sabores (24): 8x Salame, 16x Tomate', ...cambios }) as RegistroReservaCandidata

test('incluye reservas futuras válidas aunque no estén pagadas y desglosa sabores premium', () => {
    const r = normalizarReservasCandidatasFiestas([pedido()], 2026)
    assert.equal(r.pedidos, 1)
    assert.equal(r.planchas, 9)
    assert.equal(r.reservas.length, 2)
    assert.deepEqual(r.reservas[1].componentes, [{ familia: 'Premium', sandwiches: 8 }, { familia: 'Elegidos comunes', sandwiches: 16 }])
})

test('excluye cancelados, duplicados y fechas fuera de campaña', () => {
    const r = normalizarReservasCandidatasFiestas([pedido({ id: 'a', estado: 'Cancelado' }), pedido({ id: 'b', duplicado: true }), pedido({ id: 'c', fechaEntregaDia: '2026-12-25' })], 2026)
    assert.equal(r.reservas.length, 0)
    assert.equal(r.incidencias.length, 1)
})

test('cantidad inconsistente no se usa como compromiso cuantificado', () => {
    const r = normalizarReservasCandidatasFiestas([pedido({ cantidad: '3' })], 2026)
    assert.equal(r.reservas.length, 0)
    assert.match(r.incidencias[0].motivo, /cantidad/)
})
