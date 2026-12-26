import test from 'node:test'
import assert from 'node:assert/strict'
import { cuerpoModeloA, cuerpoModeloB, importeMostradoEnRecibo } from '../../components/empleados/recibosLiquidacion'
import { fechaPagoSacHistorico, formatoPeriodoSac, ORIGEN_SAC_HISTORICO } from './sac-historico'

test('SAC identifica el semestre y conserva el pago efectivo sin texto semanal', () => {
    const recibo = {
        tipo: 'SAC', periodo: 'SAC 2º Semestre 2025',
        empleado: { nombre: 'Ejemplo <prueba>', dni: '123' },
        totalNeto: 12345.67, descuentos: 500,
        desglose: { origen: ORIGEN_SAC_HISTORICO, fechaPago: '2025-12-23' },
    }
    assert.equal(importeMostradoEnRecibo(recibo), 12345.67)
    for (const imprimir of [cuerpoModeloA, cuerpoModeloB]) {
        const html = imprimir(recibo)
        assert.match(html, /Recibo de sueldo anual complementario/)
        assert.match(html, /Segundo semestre de 2025/)
        assert.match(html, /12\.345,67/)
        assert.match(html, /67\/100/)
        assert.match(html, /&lt;prueba&gt;/)
        assert.match(html, /23\/12\/2025/)
        assert.doesNotMatch(html, /semana\b/i)
    }
})

test('el período civil y la fecha real de pago son datos independientes', () => {
    assert.equal(formatoPeriodoSac(2026, 2).desde, '2026-07-01')
    assert.equal(formatoPeriodoSac(2026, 2).hasta, '2026-12-31')
    assert.equal(fechaPagoSacHistorico({ origen: ORIGEN_SAC_HISTORICO, fechaPago: '2026-02-30' }), null)
    assert.equal(fechaPagoSacHistorico({ origen: 'otro', fechaPago: '2026-12-23' }), null)
})
