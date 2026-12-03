import assert from 'node:assert/strict'
import test from 'node:test'
import { firmaDotacion } from './reportes-productividad-laboral'

test('la validación del padrón caduca al mover un operario de fábrica', () => {
    const empleados = [{ id: 'a', rol: 'PRODUCCION', activo: true, ubicacionId: 'central', fechaIngreso: new Date('2026-01-01T00:00:00Z'), sedeLegajo: 'gutierrez' as const }]
    const antes = firmaDotacion('gutierrez', '2026-09-01', '2026-11-30', empleados, [])
    const despues = firmaDotacion('gutierrez', '2026-09-01', '2026-11-30', empleados, [{ id: 'cambio', empleadoId: 'a', unidad: 'villa_elisa', desde: new Date('2026-10-01T03:00:00Z'), hasta: null, porcentaje: 100 }])
    assert.notEqual(antes, despues)
})

test('la validación del padrón caduca al cambiar el rol productivo', () => {
    const empleado = { id: 'a', rol: 'PRODUCCION', activo: true, ubicacionId: 'central', fechaIngreso: new Date('2026-01-01T00:00:00Z'), sedeLegajo: 'gutierrez' as const }
    assert.notEqual(firmaDotacion('gutierrez', '2026-09-01', '2026-11-30', [empleado], []),
        firmaDotacion('gutierrez', '2026-09-01', '2026-11-30', [{ ...empleado, rol: 'LOGISTICA' }], []))
})

test('la exclusión manual invalida la dotación antes confirmada', () => {
    const empleados = [{ id: 'a', rol: 'PRODUCCION', activo: true, ubicacionId: 'central', fechaIngreso: new Date('2026-01-01T00:00:00Z'), sedeLegajo: 'gutierrez' as const }]
    const antes = firmaDotacion('gutierrez', '2026-09-01', '2026-11-30', empleados, [])
    const despues = firmaDotacion('gutierrez', '2026-09-01', '2026-11-30', empleados, [{ id: 'exclusion', empleadoId: 'a', unidad: 'sin_capacidad', desde: new Date('2026-09-01T03:00:00Z'), hasta: new Date('2026-11-30T03:00:00Z'), porcentaje: 100 }])
    assert.notEqual(antes, despues)
})
