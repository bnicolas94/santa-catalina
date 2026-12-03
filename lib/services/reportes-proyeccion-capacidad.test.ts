import assert from 'node:assert/strict'
import test from 'node:test'
import { escenarioInicial } from '@/lib/reportes/proyeccion-capacidad'
import { requiereValidacionAdministrativa } from './reportes-proyeccion-capacidad'

test('la productividad manual sólo se puede guardar con validación ADMIN', () => {
    const escenario = escenarioInicial()
    assert.equal(requiereValidacionAdministrativa(escenario), false)
    escenario.unidades.gutierrez.referencia = 'manual'
    escenario.unidades.gutierrez.productividadManual = 10
    escenario.unidades.gutierrez.justificacionManual = 'Ensayo'
    assert.equal(requiereValidacionAdministrativa(escenario), true)
})

test('un factor premium confirmado también exige ADMIN', () => {
    const escenario = escenarioInicial()
    escenario.unidades.gutierrez.factores.Premium.validado = true
    escenario.unidades.gutierrez.factores.Premium.justificacion = 'Prueba de tiempos'
    assert.equal(requiereValidacionAdministrativa(escenario), true)
})

test('un límite operativo validado exige ADMIN aunque el cliente altere el formulario', () => {
    const escenario = escenarioInicial()
    escenario.unidades.gutierrez.restricciones.push({ nombre: 'Empaque', limitePlanchas: 800, validada: true })
    assert.equal(requiereValidacionAdministrativa(escenario), true)
})
