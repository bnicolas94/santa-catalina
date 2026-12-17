import test from 'node:test'
import assert from 'node:assert/strict'
import { buscarPersona } from './buscar-persona'

test('encuentra nombres en ambos órdenes y con acentos o comas', () => {
    assert.ok(buscarPersona('Melisa Sanchez')('Sánchez, Melisa'))
    assert.ok(buscarPersona('SÁNCHEZ,  meli')('Melisa', 'Sanchez'))
    assert.ok(!buscarPersona('Melisa Diaz')('Sánchez, Melisa'))
})

test('acepta DNI con separadores, datos incompletos y consulta vacía', () => {
    assert.ok(buscarPersona('12.345.678')(null, '12345678'))
    assert.ok(buscarPersona('12345678')('12.345.678'))
    assert.ok(buscarPersona('  ')(undefined))
})
