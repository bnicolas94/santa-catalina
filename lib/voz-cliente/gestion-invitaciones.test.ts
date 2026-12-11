import assert from 'node:assert/strict'
import test from 'node:test'
import { porcentaje, periodoGestion } from './gestion-invitaciones'
import { motivosDisponibilidad, urlPublicaVoz } from './enlaces-generales'
import { generarCsv } from './panel-exportar'

test('cohorte y denominador cero', () => {
    assert.equal(porcentaje(0, 0), null)
    assert.equal(porcentaje(1, 2), 50)
    const { inicio, fin } = periodoGestion(new URLSearchParams('desde=2026-12-10&hasta=2026-12-10'))
    assert.equal(inicio.toISOString(), '2026-12-10T03:00:00.000Z')
    assert.equal(fin.toISOString(), '2026-12-11T03:00:00.000Z')
})

test('bloqueos de distribución y URL canónica', () => {
    const url = urlPublicaVoz('/opinion/i/token', 'https://publico.example.com')
    assert.equal(url, 'https://publico.example.com/opinion/i/token')
    const enlace = { activo: true, venceAt: null, ubicacionId: null, ubicacion: null }
    assert.deepEqual(motivosDisponibilidad(enlace, { formularioLibreHabilitado: true, sucursalesHabilitadas: [] }, true, url), [])
    assert.deepEqual(motivosDisponibilidad({ ...enlace, activo: false, ubicacionId: 'sede', venceAt: new Date(0) },
        { formularioLibreHabilitado: false, sucursalesHabilitadas: [] }, false, null),
    ['DESACTIVADO', 'VENCIDO', 'FORMULARIO_DESHABILITADO', 'SIN_FORMULARIO_PUBLICADO', 'SUCURSAL_NO_DISPONIBLE', 'URL_PUBLICA_INVALIDA'])
    assert.match(generarCsv(['Referencia'], [['=1+1']]), /'=1\+1/)
})
