import assert from 'node:assert/strict'
import test from 'node:test'

import { normalizarCajasPermitidas, normalizarRolEmpleado } from './roles'

test('normaliza la identidad y los importes del tipo de empleado', () => {
    assert.deepEqual(normalizarRolEmpleado({
        nombre: ' administración general ',
        descripcion: '  Gestión interna  ',
        color: '#A3152F',
        cicloPago: 'mensual',
        jornal: '150000.129',
        valorHoraExtra: '4500',
        horasTrabajoDiarias: '8.5',
        permisoCaja: true,
        permisoFlota: true,
        permisoAtencion: true,
        permisoPantallaProduccion: true,
    }), {
        nombre: 'ADMINISTRACIÓN_GENERAL',
        descripcion: 'Gestión interna',
        color: '#a3152f',
        permisoDashboard: false,
        permisoStock: false,
        permisoCaja: true,
        permisoPersonal: false,
        permisoProduccion: false,
        permisoPantallaProduccion: true,
        permisoCostos: false,
        permisoCompras: false,
        permisoClientes: false,
        permisoPedidos: false,
        permisoLogistica: false,
        permisoFlota: true,
        permisoReportes: false,
        permisoDiarioErrores: false,
        permisoAtencion: true,
        permisoAtencionAdmin: false,
        permisoVozVer: false,
        permisoVozCasos: false,
        permisoVozOportunidades: false,
        permisoVozEstadisticas: false,
        permisoVozInvitaciones: false,
        permisoVozConfiguracion: false,
        limitarCajas: false,
        jornal: 150000.13,
        valorHoraExtra: 4500,
        horasTrabajoDiarias: 8.5,
        cicloPago: 'MENSUAL',
    })
})

test('normaliza la restricción y la lista de cajas sin duplicados', () => {
    assert.equal(normalizarRolEmpleado({ nombre: 'ROL', limitarCajas: true }).limitarCajas, true)
    assert.deepEqual(normalizarCajasPermitidas([' caja-1 ', 'caja-2']), ['caja-1', 'caja-2'])
    assert.throws(() => normalizarCajasPermitidas(['caja-1', 'caja-1']))
    assert.throws(() => normalizarCajasPermitidas('caja-1'))
})

test('rechaza importes negativos, colores y ciclos inválidos', () => {
    assert.throws(() => normalizarRolEmpleado({ nombre: 'ROL', jornal: -1 }))
    assert.throws(() => normalizarRolEmpleado({ nombre: 'ROL', color: 'rojo' }))
    assert.throws(() => normalizarRolEmpleado({ nombre: 'ROL', cicloPago: 'QUINCENAL' }))
    assert.throws(() => normalizarRolEmpleado({ nombre: 'ROL', horasTrabajoDiarias: 0 }))
    assert.throws(() => normalizarRolEmpleado({ nombre: 'ROL', horasTrabajoDiarias: 25 }))
})
