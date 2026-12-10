import assert from 'node:assert/strict'
import test from 'node:test'
import { canAccessPath } from '@/lib/access-control'
import { fotografiaCoincide, telefonoManual, ubicacionInequivoca } from './invitaciones-reglas'

test('huellas ausentes, distintas o datos modificados bloquean una reemisión', () => {
    const foto = { huellaFuente: 'a' }
    assert.equal(fotografiaCoincide(foto, foto, { cantidad: 1 }, { cantidad: 1 }), true)
    assert.equal(fotografiaCoincide(foto, foto, { cantidad: 1 }, { cantidad: 2 }), false)
    assert.equal(fotografiaCoincide(foto, { huellaFuente: 'b' }, [], []), false)
    assert.equal(fotografiaCoincide({ huellaFuente: null }, { huellaFuente: null }, [], []), false)
})

test('una asociación de sede exige una única coincidencia', () => {
    assert.equal(ubicacionInequivoca([]), null)
    assert.equal(ubicacionInequivoca([{ ubicacionId: 'a' }]), 'a')
    assert.equal(ubicacionInequivoca([{ ubicacionId: 'a' }, { ubicacionId: 'b' }]), null)
})

test('gestión administrativa y autorización de WhatsApp se comprueban por separado', () => {
    const ruta = '/api/voz-cliente/invitaciones'
    assert.equal(canAccessPath(ruta, { rol: 'OPERARIO', permisos: { permisoVozVer: true } }), false)
    assert.equal(canAccessPath(ruta, { rol: 'OPERARIO', permisos: { permisoVozInvitaciones: true } }), true)
    const numero = '+54 9 221 555 0123'
    assert.equal(telefonoManual(numero, 'OPERARIO', true, true), null)
    assert.equal(telefonoManual(numero, 'ADMIN', false, true), null)
    assert.equal(telefonoManual(numero, 'ADMIN', true, false), null)
    assert.equal(telefonoManual('123', 'ADMIN', true, true), null)
    assert.equal(telefonoManual(numero, 'ADMIN', true, true), '5492215550123')
})
