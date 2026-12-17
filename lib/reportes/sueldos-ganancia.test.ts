import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sumarSueldosGanancia } from './sueldos-ganancia'
const base = { periodo: 'Semana del 30/11/2026 al 6/12/2026', periodoHasta: null, tipo: 'NORMAL',
    desglose: null, fechaGeneracion: new Date('2026-12-09T12:00:00Z'), totalNeto: 500,
    descuentosPrestamos: 100, estado: 'pagado' }

test('imputa al cierre, suma bruto con préstamos e incluye pendientes como Analíticas', () => {
    const r = sumarSueldosGanancia([base, { ...base, estado: 'generado' },
        { ...base, estado: 'anulado' }, { ...base, estado: 'borrador' },
        { ...base, periodoHasta: new Date('2026-12-07T03:00:00Z') }], '2026-11-30', '2026-12-06')
    assert.equal(r.habitual, 1200)
    assert.equal(r.netoHabitual, 1000)
    assert.equal(r.prestamosHabitual, 200)
    assert.equal(r.pendientes, 1)
    assert.equal(r.cantidad, 2)
    assert.equal(sumarSueldosGanancia([base], '2026-11-30', '2026-12-05').monto, 0)
})

test('extraordinarias por generación argentina y separadas de nómina habitual', () => {
    const l = { ...base, tipo: 'SAC', fechaGeneracion: new Date('2026-12-07T01:00:00Z') }
    const r = sumarSueldosGanancia([base, l], '2026-11-30', '2026-12-06')
    assert.equal(r.habitual, 600)
    assert.equal(r.extraordinario, 600)
    assert.equal(r.monto, 1200)
    assert.equal(sumarSueldosGanancia([l], '2026-12-07', '2026-12-13').monto, 0)
})

test('históricos sin cierre quedan señalados con fecha estimada', () => {
    const r = sumarSueldosGanancia([{ ...base, periodo: 'Histórico' }], '2026-12-09', '2026-12-09')
    assert.equal(r.estimadas, 1)
    assert.equal(r.monto, 600)
})
