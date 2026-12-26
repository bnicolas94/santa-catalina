import assert from 'node:assert/strict'
import test from 'node:test'
import { desgloseBorradorVisible } from './supervision-borradores'

test('muestra la entrada corregida guardada aunque la salida falte y las horas sean cero', () => {
    const texto = desgloseBorradorVisible([{ fecha: '2026-12-26', entrada: '09:00', salida: null, horasTrabajadas: 0, horasExtras: 0, horasJornada: 8, totalDia: 0, ajusteManual: true, motivoInasistencia: 'privado' }])
    assert.match(texto, /2026-12-26 \| Entrada: 09:00 \| Salida: Sin registrar/)
    assert.match(texto, /Horas trabajadas: 0 \| Horas extras: 0/)
    assert.match(texto, /Ajuste registrado/)
    assert.doesNotMatch(texto, /privado/)
})

test('conserva varias fechas e importes sin recalcularlos ni confundir cero y dato ausente', () => {
    const datos = [{ fecha: '2026-12-25', entrada: null, horasTrabajadas: 0, esFranco: true }, { fecha: '2026-12-26', entrada: '08:15', salida: '20:00', horasTrabajadas: 11.75, horasExtras: 3.75, totalDia: 123456.78 }]
    const resultado = desgloseBorradorVisible(datos)
    assert.equal(resultado.split('\n').length, 2)
    assert.match(resultado, /Horas extras: Sin dato/)
    assert.match(resultado, /Franco/)
    assert.match(resultado, /Horas trabajadas: 11.75 \| Horas extras: 3.75/)
    assert.match(resultado, /Total día: \$123456.78/)
    assert.equal(datos[1].entrada, '08:15')
})

test('marca explícitamente los borradores sin desglose y las jornadas inválidas', () => {
    assert.equal(desgloseBorradorVisible(null), 'Sin desglose guardado')
    assert.equal(desgloseBorradorVisible([]), 'Sin desglose guardado')
    assert.equal(desgloseBorradorVisible({ entrada: '09:00' }), 'Sin desglose guardado')
    assert.equal(desgloseBorradorVisible([null]), 'Jornada inválida; revisar borrador')
})
