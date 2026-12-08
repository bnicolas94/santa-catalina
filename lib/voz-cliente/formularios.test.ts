import assert from 'node:assert/strict'
import test from 'node:test'
import { validarFormulario } from './formularios'

const base = {
    preguntas: [{ codigo: 'general', texto: 'Calificación', tipo: 'ESTRELLAS', obligatoria: true, activa: true }],
    categorias: [{ codigo: 'producto', nombre: 'Producto', padreCodigo: null, activa: true },
        { codigo: 'sabor', nombre: 'Sabor', padreCodigo: 'producto', activa: true }],
}

test('la nueva versión exige calificación y categorías coherentes', () => {
    const validado = validarFormulario(base)
    assert.equal(validado.preguntas[0].orden, 1)
    assert.equal(validado.categorias[1].padreCodigo, 'producto')
    assert.throws(() => validarFormulario({ ...base, preguntas: [{ ...base.preguntas[0], obligatoria: false }] }), /calificación general/)
    assert.throws(() => validarFormulario({ ...base, categorias: [...base.categorias, base.categorias[1]] }), /repetidos/)
    assert.throws(() => validarFormulario({ ...base, categorias: [{ ...base.categorias[1], padreCodigo: 'desconocido' }] }), /subcategoría/)
})
