import test from 'node:test'
import assert from 'node:assert/strict'
import { imputacion, panoramaNomina, periodoAnterior, fechaLegajo } from './panorama'
import { calcularAusentismoRRHH } from './metricas-rrhh'
import { instanteRRHH } from '../rrhh/fechas'

test('compara meses completos y semanas entre dos meses', () => {
    assert.deepEqual(periodoAnterior('2026-03-01', '2026-03-31'), { desde: '2026-02-01', hasta: '2026-02-28' })
    assert.deepEqual(periodoAnterior('2026-11-30', '2026-12-06'), { desde: '2026-11-23', hasta: '2026-11-29' })
    assert.equal(fechaLegajo(new Date('2026-12-01')), '2026-12-01')
})

test('un pago posterior queda en la semana trabajada; señala datos incompletos', () => {
    const base = { tipo: 'NORMAL', periodo: 'Semana del 30/11/2026 al 6/12/2026', periodoHasta: null, desglose: null, fechaGeneracion: instanteRRHH('2026-12-08') }
    assert.equal(imputacion(base).fecha, '2026-12-06')
    assert.equal(imputacion({ ...base, periodoHasta: instanteRRHH('2026-12-05') }).fecha, '2026-12-05')
    assert.deepEqual(imputacion({ ...base, periodo: '' }), { fecha: '2026-12-08', estimado: true })
    assert.equal(imputacion({ ...base, tipo: 'SAC' }).fecha, '2026-12-08')
})

test('concilia sedes, personas y ajustes sin duplicar importes', () => {
    const r = { empleadoId: '1', empleado: { nombre: 'Eva', apellido: 'Díaz', ubicacion: null, area: null }, totalNeto: 90, descuentosPrestamos: 10, horasExtras: 1, ajusteHorasExtras: 0.5, montoHorasExtras: 30 }
    const p = panoramaNomina([r, r, { ...r, empleadoId: '2', horasExtras: 3, empleado: { ...r.empleado, ubicacion: { nombre: 'Local' } } }])
    assert.equal(p.bruto, 300)
    assert.equal(p.neto, 270)
    assert.equal(p.cantidad, 2)
    assert.equal(p.sedes.length, 2)
    assert.equal(p.areas[0].importe, 90)
    assert.deepEqual(p.ranking.map(f => f.horas), [3, 2])
    assert.equal(p.ranking[1].ajustes, 1)
})

test('primera entrada, excepción, franco, vacaciones, ausencias y jornadas sin información', () => {
    const turno = { horaInicio: '12:00', horaFin: '20:00', horasEsperadas: 8, toleranciaMinutos: 5 }
    const resultado = calcularAusentismoRRHH({
        desde: '2026-11-30', hasta: '2026-12-06', feriados: [],
        empleados: [{ id: 'a', nombre: 'Eva', diasTrabajoSemana: 'Todos' }],
        plan: { plantillas: [{ empleadoId: 'a', vigenciaDesde: instanteRRHH('2026-11-01'), dias: [{ ...turno, diaSemana: 1, horaInicio: '09:00' }] }],
            excepciones: [{ empleadoId: 'a', fecha: instanteRRHH('2026-11-30'), detalle: turno },
                { empleadoId: 'a', fecha: instanteRRHH('2026-12-01'), detalle: { ...turno, esFranco: true } }] },
        entradas: ['16:00:00', '12:05:00'].map(hora => ({ empleadoId: 'a', empleadoNombre: 'Eva', fechaHora: instanteRRHH('2026-11-30', hora), horaObjetivo: '09:00' })),
        ausencias: ['VACACIONES', 'JUSTIFICADA_PAGA', 'INJUSTIFICADA'].map((tipo, i) => ({ empleadoId: 'a', fecha: '2026-12-0' + (i + 2), tipo })),
    })
    assert.equal(resultado.puntualidad.totalEntradas, 1)
    assert.equal(resultado.puntualidad.tardanzas, 0)
    assert.equal(resultado.jornadasEsperadas, 5)
    assert.equal(resultado.justificadas, 1)
    assert.equal(resultado.injustificadas, 1)
    assert.equal(resultado.sinEntrada, 2)
})
