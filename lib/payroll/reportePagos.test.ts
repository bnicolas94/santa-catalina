import assert from 'node:assert/strict'
import test from 'node:test'
import { ordenarReportePagosAlfabeticamente, resumirPagosPorCaja } from './reportePagos'

test('ordena el reporte de pagos de A a Z ignorando acentos y mayúsculas', () => {
    const original = [
        { id: '4', empleado: 'Yaqueline Acosta' },
        { id: '3', empleado: 'Érica Gómez' },
        { id: '2', empleado: 'ana Pérez' },
        { id: '1', empleado: 'Álvaro Díaz' },
    ]

    const ordenadas = ordenarReportePagosAlfabeticamente(original)

    assert.deepEqual(ordenadas.map(fila => fila.id), ['1', '2', '3', '4'])
    assert.deepEqual(original.map(fila => fila.id), ['4', '3', '2', '1'])
})

test('agrupa pagos vigentes por la caja contable real', () => {
    const resumen = resumirPagosPorCaja([
        { id: 'liq-1', empleadoId: 'ana', empleado: 'Ana', totalNeto: 100_000, pagosCaja: [{ cajaOrigen: 'fabrica', nombreCaja: 'Caja Chica Fábrica', monto: 100_000, estado: 'activo' }] },
        { id: 'liq-1-complemento', empleadoId: 'ana', empleado: 'Ana', totalNeto: 10_000, pagosCaja: [{ cajaOrigen: 'fabrica', nombreCaja: 'Caja Chica Fábrica', monto: 10_000, estado: 'activo' }] },
        { id: 'liq-2', empleadoId: 'beto', empleado: 'Beto', totalNeto: 80_000, pagosCaja: [{ cajaOrigen: 'villa', nombreCaja: 'Caja Chica Villa Elisa', monto: 50_000, estado: 'activo' }, { cajaOrigen: 'fabrica', nombreCaja: 'Caja Chica Fábrica', monto: 30_000, estado: 'activo' }] },
        { id: 'liq-3', empleado: 'Carla', totalNeto: 70_000, pagosCaja: [] },
        { id: 'liq-4', empleado: 'Damián', totalNeto: 60_000, estado: 'anulado', pagosCaja: [{ cajaOrigen: 'villa', nombreCaja: 'Caja Chica Villa Elisa', monto: 60_000, estado: 'activo' }] },
    ])

    assert.deepEqual(resumen, [
        { cajaOrigen: 'fabrica', nombreCaja: 'Caja Chica Fábrica', monto: 140_000, empleados: 2, movimientos: 3 },
        { cajaOrigen: 'villa', nombreCaja: 'Caja Chica Villa Elisa', monto: 50_000, empleados: 1, movimientos: 1 },
        { cajaOrigen: null, nombreCaja: 'Sin caja registrada', monto: 70_000, empleados: 1, movimientos: 1 },
    ])
})

test('no cuenta movimientos anulados y evita importes inválidos', () => {
    assert.deepEqual(resumirPagosPorCaja([
        { id: 'liq-1', empleado: 'Ana', totalNeto: 10, pagosCaja: [{ cajaOrigen: 'caja', monto: 10, estado: 'anulado' }] },
        { id: 'liq-2', empleado: 'Beto', totalNeto: 0, pagosCaja: [{ cajaOrigen: 'caja', monto: 20, estado: 'activo' }] },
    ]), [
        { cajaOrigen: null, nombreCaja: 'Sin caja registrada', monto: 10, empleados: 1, movimientos: 1 },
    ])
})

