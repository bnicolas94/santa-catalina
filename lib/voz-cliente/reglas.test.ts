import assert from 'node:assert/strict'
import test from 'node:test'
import { estadoInvitacion, hashToken, posibleRiesgoAlimentario, prioridadInicial, tokenNuevo, tokenValido, validarConfiguracion, validarReferenciaPedido } from './reglas'
import { CONFIG_INICIAL } from './inicial'

test('tokens de 256 bits: formato, hash y unicidad', () => {
    const tokens = Array.from({ length: 100 }, tokenNuevo)
    assert.equal(new Set(tokens).size, tokens.length)
    for (const token of tokens) {
        assert.equal(tokenValido(token), true)
        assert.equal(hashToken(token).length, 64)
        assert.notEqual(hashToken(token), token)
    }
    assert.equal(tokenValido('pedido-123'), false)
})

test('referencia externa valida fecha argentina y conserva clave compuesta', () => {
    const base = { spreadsheetId: 'sheet', hoja: 'Pedidos_online', externalId: '42', fechaEntrega: '2026-12-08', estadoFuente: 'Entregado' }
    assert.deepEqual(validarReferenciaPedido(base).productos, [])
    assert.throws(() => validarReferenciaPedido({ ...base, fechaEntrega: '2026-02-30' }), /fecha inválida/)
    assert.throws(() => validarReferenciaPedido({ ...base, externalId: '' }), /longitud inválida/)
})

test('la prioridad alimentaria prevalece aunque la calificación sea alta', () => {
    assert.equal(prioridadInicial(5, [], 'Encontré un cuerpo extraño'), 'CRITICA')
    assert.equal(prioridadInicial(1, []), 'ALTA')
    assert.equal(prioridadInicial(3, ['demora_entrega']), 'MEDIA')
    assert.equal(prioridadInicial(5, []), 'BAJA')
    assert.equal(prioridadInicial(5, ['nuevo_riesgo'], '', { categoriasCriticas: ['nuevo_riesgo'], palabrasCriticas: [], categoriasAltas: [], categoriasMedias: [] }), 'CRITICA')
    assert.equal(posibleRiesgoAlimentario(['inocuidad']), true)
    assert.equal(posibleRiesgoAlimentario([], 'Encontré un cuerpo extraño'), true)
    assert.equal(posibleRiesgoAlimentario(['nuevo_riesgo']), false)
})

test('estado de invitación respeta revocación, respuesta y vencimiento', () => {
    const base = { venceAt: new Date('2100-01-01'), enviadaAt: null, respondidaAt: null, revocadaAt: null }
    assert.equal(estadoInvitacion(base), 'GENERADA')
    assert.equal(estadoInvitacion({ ...base, enviadaAt: new Date() }), 'ENVIADA')
    assert.equal(estadoInvitacion({ ...base, venceAt: new Date('2000-01-01') }), 'VENCIDA')
    assert.equal(estadoInvitacion({ ...base, respondidaAt: new Date() }), 'RESPONDIDA')
    assert.equal(estadoInvitacion({ ...base, revocadaAt: new Date() }), 'REVOCADA')
})

test('configuración rechaza umbrales fuera de rango', () => {
    assert.deepEqual(validarConfiguracion(CONFIG_INICIAL), CONFIG_INICIAL)
    assert.throws(() => validarConfiguracion({ ...CONFIG_INICIAL, vigenciaEnlaceDias: 31 }), /inválido/)
    assert.throws(() => validarConfiguracion({ ...CONFIG_INICIAL, recurrenciaCasos: 1 }), /inválido/)
    assert.throws(() => validarConfiguracion({ ...CONFIG_INICIAL, sucursalesHabilitadas: ['sede', 'sede'] }), /inválidas/)
})
