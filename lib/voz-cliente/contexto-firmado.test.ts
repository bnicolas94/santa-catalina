import assert from 'node:assert/strict'
import test from 'node:test'
import { firmarContexto, verificarContexto } from './contexto-firmado'

const secreto = 'clave-de-prueba-con-32-caracteres-minimo'
const ahora = new Date('2026-12-10T12:00:00Z')

test('la versión entregada queda ligada al acceso y sobrevive una publicación posterior', () => {
    const acceso = { tipo: 'libre' } as const
    const recibido = firmarContexto('version-1', acceso, ahora, secreto)
    const vigenteLuego = 'version-2'
    assert.equal(verificarContexto(recibido, acceso, new Date(ahora.getTime() + 3600000), secreto), 'version-1')
    assert.notEqual(verificarContexto(recibido, acceso, ahora, secreto), vigenteLuego)
    assert.throws(() => verificarContexto(recibido, { tipo: 'enlace', codigo: 'codigo123' }, ahora, secreto))
    assert.throws(() => verificarContexto(`${recibido.slice(0, -1)}x`, acceso, ahora, secreto))
    assert.throws(() => verificarContexto(recibido, acceso, new Date(ahora.getTime() + 25 * 3600000), secreto), /venció/)
})
