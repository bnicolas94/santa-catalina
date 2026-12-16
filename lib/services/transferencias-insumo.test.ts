import assert from 'node:assert/strict'
import test from 'node:test'
import { cruzar, puedeCargar, cantidadSecundariaTransferida, leerTransferenciaInput } from './transferencias-insumo'

const base = {
    numero: 'A-001', lado: 'egreso' as const,
    origenId: 'origen', destinoId: 'destino', observaciones: 'Envío semanal',
    renglones: [{ insumoId: 'harina', cantidad: 2.5 }],
}

test('valida una transferencia con varios insumos y cantidades fraccionarias', () => {
    assert.deepEqual(leerTransferenciaInput({ ...base, renglones: [
        { insumoId: 'harina', cantidad: 2.5 }, { insumoId: 'sal', cantidad: 0.125 },
    ] }), { ...base, renglones: [
        { insumoId: 'harina', cantidad: 2.5 }, { insumoId: 'sal', cantidad: 0.125 },
    ] })
})

test('impide transferencias sin destino distinto, repetidas o con cantidad inválida', () => {
    assert.throws(() => leerTransferenciaInput({ ...base, destinoId: 'origen' }), /distintos/)
    assert.throws(() => leerTransferenciaInput({ ...base, renglones: [base.renglones[0], base.renglones[0]] }), /dos veces/)
    assert.throws(() => leerTransferenciaInput({ ...base, renglones: [{ insumoId: 'harina', cantidad: -1 }] }), /positiva/)
    assert.throws(() => leerTransferenciaInput({ ...base, renglones: [{ insumoId: 'harina', cantidad: 0.0000001 }] }), /6 decimales/)
    assert.throws(() => leerTransferenciaInput({ ...base, renglones: [{ insumoId: 'harina', cantidad: '2' }] }), /positiva/)
})

test('mueve el stock secundario en proporción y preserva el remanente al transferir todo', () => {
    assert.equal(cantidadSecundariaTransferida(2.5, 10, 4), 1)
    assert.equal(cantidadSecundariaTransferida(10, 10, 4.123456), 4.123456)
    assert.equal(cantidadSecundariaTransferida(2, 10, 0), 0)
    assert.equal(cantidadSecundariaTransferida(9, 10, 0.0000009), 0.0000009)
})

test('cada sede carga su lado y ADMIN puede registrar ambos', () => {
    for (const lado of ['ingreso','egreso'] as const) {
        const input = { ...base, lado }
        assert.equal(puedeCargar(input, 'origen', false), lado === 'egreso')
        assert.equal(puedeCargar(input, 'destino', false), lado === 'ingreso')
        assert.equal(puedeCargar(input, null, true), true)
        assert.equal(puedeCargar(input, null, false), false)
    }
    assert.throws(() => leerTransferenciaInput({ ...base, numero: '' }))
    assert.equal(leerTransferenciaInput({ ...base, numero: ' a-001 ' }).numero, 'A-001')
})

test('cruce independiente del orden distingue faltantes, sedes y cantidades', () => {
    const harina = { ...base.renglones[0], nombre: 'Harina', unidad: 'kg' }
    const sal = { ...harina, insumoId: 'sal', nombre: 'Sal' }
    const egreso = { ...base, lineas: [harina, sal] }
    const ingreso = { ...base, lado: 'ingreso', lineas: [sal, harina] }
    assert.equal(cruzar([ingreso])[0].estado, 'Falta egreso')
    assert.equal(cruzar([egreso])[0].estado, 'Falta ingreso')
    assert.equal(cruzar([ingreso, egreso])[0].estado, 'Conciliado')
    assert.equal(cruzar([egreso, { ...ingreso, numero: '002' }]).length, 2)
    for (const cambio of [{ destinoId: 'otra' }, { lineas: [sal] }, { lineas: [sal, { ...harina, cantidad: 3 }] }, { lineas: [sal, { ...harina, unidad: 'g' }] }]) {
        assert.equal(cruzar([egreso, { ...ingreso, ...cambio }])[0].estado, 'Diferencias')
    }
})
