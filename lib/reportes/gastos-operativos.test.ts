import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resumenOperativo, validarCambiosOperativos } from './gastos-operativos'

const categorias = [
    { id: 'a', nombre: 'Luz', activo: true, esOperativo: true, monto: 100.15, cantidad: 2 },
    { id: 'b', nombre: 'Comisiones', activo: true, esOperativo: false, monto: 70.05, cantidad: 1 },
    { id: 'c', nombre: 'Otro', activo: false, esOperativo: true, monto: 4, cantidad: 1 },
]

test('incluye el historial inactivo y simula cambios sin alterar las categorías', () => {
    const original = resumenOperativo(categorias)
    assert.deepEqual(original, { gastos: 104.15, excluidos: 70.05, impacto: 0 })
    const cambios = [{ id: 'a', esOperativo: false }, { id: 'b', esOperativo: true }]
    assert.deepEqual(resumenOperativo(categorias, cambios), { gastos: 74.05, excluidos: 100.15, impacto: 30.1 })
    assert.equal(resumenOperativo(categorias, [cambios[1]]).impacto, -70.05)
    assert.deepEqual(resumenOperativo(categorias), original)
})

test('acepta cambios individuales y múltiples, rechaza el lote completo ante errores', () => {
    const a = { id: 'a', esOperativo: false }
    const b = { id: 'b', esOperativo: true }
    assert.deepEqual(validarCambiosOperativos(a), [a])
    assert.deepEqual(validarCambiosOperativos({ cambios: [b, a] }), [a, b])
    for (const cambio of [null, {}, { cambios: [] }, { cambios: [a, a] }, { cambios: [b, null] },
        { id: ' ', esOperativo: true }, { id: 'a', esOperativo: 'false' }, { id: 'a', esOperativo: { set: true } }]) {
        assert.equal(validarCambiosOperativos(cambio), null)
    }
})
