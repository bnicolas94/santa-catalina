import assert from 'node:assert/strict'
import test from 'node:test'
import { validarFormulario } from './formularios'

const base = {
    preguntas: [
        { codigo: 'general', texto: 'Calificación', tipo: 'ESTRELLAS', obligatoria: true, activa: true },
        { codigo: 'mejoras', texto: 'Mejoras', tipo: 'MULTIPLE', obligatoria: false, activa: true },
        { codigo: 'motivo_disconformidad', texto: 'Motivo', tipo: 'TEXTO', obligatoria: false, activa: true },
        { codigo: 'comentario', texto: 'Comentario', tipo: 'TEXTO', obligatoria: false, activa: true },
        { codigo: 'recompra', texto: 'Recompra', tipo: 'OPCION', obligatoria: true, activa: true },
        { codigo: 'contacto', texto: 'Contacto', tipo: 'CONTACTO', obligatoria: false, activa: true },
    ],
    categorias: [{ codigo: 'producto', nombre: 'Producto', padreCodigo: null, activa: true },
        { codigo: 'sabor', nombre: 'Sabor', padreCodigo: 'producto', activa: true }],
}

test('la nueva versión exige calificación y categorías coherentes', () => {
    const validado = validarFormulario(base)
    assert.equal(validado.preguntas[0].orden, 1)
    assert.equal(validado.categorias[1].padreCodigo, 'producto')
    assert.throws(() => validarFormulario({ ...base, preguntas: base.preguntas.map(p => p.codigo === 'general' ? { ...p, obligatoria: false } : p) }), /obligatoriedad incompatible/)
    assert.throws(() => validarFormulario({ ...base, categorias: [...base.categorias, base.categorias[1]] }), /repetidos/)
    assert.throws(() => validarFormulario({ ...base, categorias: [{ ...base.categorias[1], padreCodigo: 'desconocido' }] }), /subcategoría/)
    assert.throws(() => validarFormulario({ ...base, preguntas: [...base.preguntas, { codigo: 'nueva', texto: 'Nueva', tipo: 'TEXTO', obligatoria: false, activa: true }] }), /no está soportada/)
    assert.throws(() => validarFormulario({ ...base, preguntas: base.preguntas.map(p => p.codigo === 'recompra' ? { ...p, opciones: ['SI', 'NO'] } : p) }), /Opciones incompatibles/)
    assert.throws(() => validarFormulario({ ...base, preguntas: base.preguntas.map(p => p.codigo === 'contacto' ? { ...p, activa: false } : p) }), /incompatible/)
})
