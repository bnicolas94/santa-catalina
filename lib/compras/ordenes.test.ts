import assert from 'node:assert/strict'
import test from 'node:test'
import { leerOrdenCompraInput } from './ordenes'

test('valida y normaliza una orden con cantidades decimales', () => {
    assert.deepEqual(leerOrdenCompraInput({ proveedorId: 'p1', ubicacionId: '', observaciones: '  urgente ', detalles: [{ insumoId: 'i1', cantidad: '2.5', observaciones: '' }] }), {
        proveedorId: 'p1', ubicacionId: null, observaciones: 'urgente', detalles: [{ insumoId: 'i1', cantidad: 2.5, cantidadBultos: null, unidadesPorBulto: null, observaciones: null }],
    })
})

test('calcula la cantidad total cuando el renglón se ingresa en cajas o bultos', () => {
    assert.deepEqual(leerOrdenCompraInput({
        proveedorId: 'p1',
        detalles: [{ insumoId: 'i1', modoCantidad: 'bultos', cantidadBultos: '3', unidadesPorBulto: '12' }],
    }).detalles[0], {
        insumoId: 'i1',
        cantidad: 36,
        cantidadBultos: 3,
        unidadesPorBulto: 12,
        observaciones: null,
    })
})

test('rechaza órdenes vacías, duplicadas o cantidades inválidas', () => {
    const base = { proveedorId: 'p1', detalles: [{ insumoId: 'i1', cantidad: 1 }] }
    assert.throws(() => leerOrdenCompraInput({ ...base, detalles: [] }))
    assert.throws(() => leerOrdenCompraInput({ ...base, detalles: [base.detalles[0], base.detalles[0]] }))
    assert.throws(() => leerOrdenCompraInput({ ...base, detalles: [{ insumoId: 'i1', cantidad: 'abc' }] }))
    assert.throws(() => leerOrdenCompraInput({ ...base, detalles: [{ insumoId: 'i1', cantidad: 0 }] }))
    assert.throws(() => leerOrdenCompraInput({ ...base, detalles: [{ insumoId: 'i1', modoCantidad: 'bultos', cantidadBultos: 2, unidadesPorBulto: 0 }] }))
    assert.throws(() => leerOrdenCompraInput({ ...base, detalles: [{ insumoId: 'i1', modoCantidad: 'bultos', cantidadBultos: 1_000_000, unidadesPorBulto: 1_001 }] }))
})
