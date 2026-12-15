import test from 'node:test'
import assert from 'node:assert/strict'
import { ajustar, disponibles, distribuir } from './escritorio'

test('respeta permisos, denegaciones individuales y Caja de locales', () => {
    assert.equal(disponibles({ rol: 'ADMIN' }).length, 3)
    assert.deepEqual(disponibles({ rol: 'ADMIN_OPS', permisos: {} }), [])
    assert.deepEqual(disponibles({ ubicacionTipo: 'LOCAL', permisos: { permisoCostos: true } })
        .map(m => m.ruta), ['/costos/transferencias', '/caja'])
})

test('tres transferencias y caja ocupan cuatro cuadrantes independientes', () => {
    const area = { width: 1200, height: 800 }
    const rects = Array.from({ length: 4 }, (_, i) => distribuir(area, i, 4, true))
    assert.deepEqual(rects.map(r => [r.left, r.top]), [[0,0], [600,0], [0,400], [600,400]])
    for (const r of rects) assert.deepEqual(ajustar(r, area), r)
})

test('al reducir la pantalla se puede seguir alcanzando la barra de título', () => {
    const area = { width: 510, height: 360 }
    assert.deepEqual(ajustar({ left: 900, top: -5, width: 700, height: 400 }, area),
        { ...area, left: 0, top: 0 })
})
