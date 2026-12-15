import test from 'node:test'
import assert from 'node:assert/strict'
import { capturar, espaciosValidos, posicion } from './espacios'
import { disponibles } from './escritorio'
import { claveBorradores, leerBorrador } from './borrador-transferencia'

const admin = disponibles({ rol: 'ADMIN' })
const area = { width: 1200, height: 800 }
const rect = { width: 600, height: 400, left: 100, top: 80 }

test('los espacios guardan instancias, orden y tamaño relativo sin identificadores ni filtros', () => {
    const ventanas = capturar([
        { ruta: '/empleados/privado', rect, z: 3, mini: true },
        { ruta: '/caja?filtro=privado', rect, z: 1, max: true },
        { ruta: '/caja', rect, z: 2 },
    ], area, admin)
    assert.deepEqual(ventanas.map(v => v.ruta), ['/caja', '/caja', '/empleados'])
    assert.equal(ventanas[0].max, true)
    assert.equal(ventanas[2].mini, true)
    assert.deepEqual(posicion(ventanas[0].rect, area), rect)
    assert.equal(JSON.stringify(ventanas).includes('privado'), false)
    const visibles = espaciosValidos([{ nombre: 'Trabajo', ventanas }], disponibles({ permisos: { permisoCaja: true } }))
    assert.equal(visibles[0].ventanas.length, 2)
})

test('el almacenamiento local no habilita rutas ni dimensiones inválidas', () => {
    const ventanas = [{ ruta: 'https://example.org', rect }, { ruta: '/caja', rect: { ...rect, left: -1 } }, null]
    assert.deepEqual(espaciosValidos([{ nombre: 'X', ventanas }], admin), [])
    assert.deepEqual(espaciosValidos(null, admin), [])
})

test('borradores aislados por usuario, cantidades parciales sin coerción y datos dañados rechazados', () => {
    assert.notEqual(claveBorradores('a'), claveBorradores('b'))
    const datos = { origenId: 'a', destinoId: 'b', observaciones: '', renglones: [{ insumoId: '', cantidad: '0.45' }] }
    assert.deepEqual(leerBorrador(JSON.stringify(datos)), datos)
    assert.equal(leerBorrador('incompleto'), null)
    assert.equal(leerBorrador(JSON.stringify({ ...datos, renglones: [null] })), null)
})
