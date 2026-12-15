import assert from 'node:assert/strict'
import test from 'node:test'
import { cantidadSecundariaTransferida, leerTransferenciaInput } from './transferencias-insumo'

const base = {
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
