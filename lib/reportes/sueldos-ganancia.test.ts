import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sumarSueldosGanancia } from './sueldos-ganancia'

test('incluye semanas pagadas por inicio trabajado aunque se paguen después y señala pendientes', () => {
    const base = { periodo: 'Semana del 30/11/2026 al 6/12/2026', periodoDesde: null,
        fechaGeneracion: new Date('2026-12-09T12:00:00Z'), totalNeto: 500, estado: 'pagado' }
    const r = sumarSueldosGanancia([base, { ...base, totalNeto: 250, periodoDesde: new Date('2026-12-06T03:00:00Z') },
        { ...base, estado: 'anulado' }, { ...base, estado: 'generado' },
        { ...base, periodoDesde: new Date('2026-12-07T03:00:00Z') }], '2026-11-30', '2026-12-06')
    assert.deepEqual(r, { monto: 750, cantidad: 2, pendientes: 1 })
})

test('sin período utiliza día argentino y no asigna pagos a dos rangos', () => {
    const l = { periodo: 'Histórico', periodoDesde: null, fechaGeneracion: new Date('2026-12-07T01:00:00Z'), totalNeto: 100, estado: 'pagado' }
    assert.equal(sumarSueldosGanancia([l], '2026-11-30', '2026-12-06').monto, 100)
    assert.equal(sumarSueldosGanancia([l], '2026-12-07', '2026-12-13').monto, 0)
})
