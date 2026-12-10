import test from 'node:test'
import assert from 'node:assert/strict'
import { agruparRecurrencias, señalesOpinion } from './recurrencias'
import { identidadCategoria, tasasEfectividad, TRANSICIONES_OPORTUNIDAD, validarAccion } from './oportunidades-reglas'
import { validarConfiguracion } from './reglas'
import { CONFIG_INICIAL } from './inicial'

const config = CONFIG_INICIAL
const categoria = (codigo: string, nombre: string, id = codigo, padre: { codigo: string; nombre: string } | null = null) => ({ id, codigo, nombre, identidadSemantica: null, padre })
function opinion(id: string, fecha: string, c = categoria('demora', 'Demora'), sede: string | null = 'sede-a', estrellas = 5) {
    return { id, createdAt: new Date(fecha), ubicacionId: sede, modalidad: 'RETIRO', riesgoAlimentario: false, pedidoExterno: { canal: 'WEB' },
        categorias: [{ categoria: c }], respuestas: [{ valor: estrellas, pregunta: { codigo: 'puntualidad', texto: 'Puntualidad' } }], caso: null }
}
type Opinion = Parameters<typeof agruparRecurrencias>[0][number]
const asOpiniones = (items: ReturnType<typeof opinion>[]) => items as Opinion[]

test('tres opiniones distintas con cinco estrellas y disconformidad generan recurrencia', () => {
    const items = asOpiniones([opinion('1', '2026-12-01'), opinion('2', '2026-12-03'), opinion('3', '2026-12-07')])
    const grupos = agruparRecurrencias(items, config)
    assert.ok(grupos.some(x => x.dimension === 'GENERAL' && x.opinionIds.size === 3))
    assert.ok(grupos.some(x => x.dimension === 'SUCURSAL' && x.ubicacionId === 'sede-a'))
})

test('umbral configurable, deduplicación y separación de sucursales', () => {
    const items = asOpiniones([opinion('1', '2026-12-01'), opinion('1', '2026-12-01'), opinion('2', '2026-12-02', undefined, 'sede-b'), opinion('3', '2026-12-03', undefined, null)])
    const grupos = agruparRecurrencias(items, { ...config, recurrenciaCasos: 3 })
    assert.equal(grupos.filter(x => x.dimension === 'GENERAL').length, 1)
    assert.equal(grupos.filter(x => x.dimension === 'SUCURSAL').length, 0)
    assert.equal(agruparRecurrencias(items, { ...config, recurrenciaCasos: 4 }).length, 0)
})

test('sucursal no identificada mantiene grupo propio', () => {
    const items = asOpiniones(['1', '2', '3'].map(id => opinion(id, '2026-12-01', undefined, null)))
    assert.ok(agruparRecurrencias(items, config).some(x => x.dimension === 'SUCURSAL' && x.ubicacionId === null))
})

test('categorías equivalentes entre versiones y códigos reutilizados con otro significado', () => {
    const igual = asOpiniones([opinion('1', '2026-12-01', categoria('demora', 'Demora', 'v1')), opinion('2', '2026-12-02', categoria('demora', 'Demora', 'v2')), opinion('3', '2026-12-03', categoria('demora', 'Demora', 'v3'))])
    assert.ok(agruparRecurrencias(igual, config).some(x => x.dimension === 'GENERAL'))
    const distinto = asOpiniones([opinion('1', '2026-12-01', categoria('demora', 'Demora')), opinion('2', '2026-12-02', categoria('demora', 'Falta de stock')), opinion('3', '2026-12-03', categoria('demora', 'Demora'))])
    assert.equal(agruparRecurrencias(distinto, config).length, 0)
    assert.notEqual(identidadCategoria(categoria('x', 'A')), identidadCategoria(categoria('x', 'B')))
})

test('ninguno no genera señal; aspectos de 1 y 2 estrellas sí', () => {
    const sin = opinion('1', '2026-12-01', categoria('ninguno', 'Todo bien'))
    assert.equal(señalesOpinion(sin as Opinion, config).size, 0)
    const baja = { ...sin, respuestas: [{ valor: 2, pregunta: { codigo: 'puntualidad', texto: 'Puntualidad' } }] }
    assert.equal(señalesOpinion(baja as Opinion, config).size, 1)
})

test('tasas por 100, períodos distintos, muestra insuficiente y base cero', () => {
    const ok = tasasEfectividad({ opiniones: 100, incidencias: 10, dias: 7 }, { opiniones: 50, incidencias: 2, dias: 7 }, 20)
    assert.equal(ok.tasaAntes, 10); assert.equal(ok.tasaDespues, 4); assert.equal(ok.variacionRelativa, -60); assert.equal(ok.evidenciaSuficiente, true)
    assert.equal(tasasEfectividad({ opiniones: 100, incidencias: 0, dias: 7 }, { opiniones: 100, incidencias: 1, dias: 7 }, 20).variacionRelativa, null)
    assert.equal(tasasEfectividad({ opiniones: 10, incidencias: 1, dias: 7 }, { opiniones: 100, incidencias: 1, dias: 14 }, 20).evidenciaSuficiente, false)
})

test('transiciones y cancelación de acciones', () => {
    assert.deepEqual(TRANSICIONES_OPORTUNIDAD.CERRADA, ['EN_ANALISIS'])
    assert.ok(!TRANSICIONES_OPORTUNIDAD.DETECTADA.includes('CERRADA'))
    assert.throws(() => validarAccion({ tipo: 'CORRECTIVA', descripcion: 'X', estado: 'CANCELADA' }))
    assert.equal(validarAccion({ tipo: 'CORRECTIVA', descripcion: 'X', estado: 'CANCELADA', cancelacionMotivo: 'Duplicada' }).estado, 'CANCELADA')
})

test('configuración del motor se valida en servidor', () => {
    assert.equal(validarConfiguracion(CONFIG_INICIAL).recurrenciaCasos, 3)
    assert.throws(() => validarConfiguracion({ ...CONFIG_INICIAL, recurrenciaDimensiones: ['GENERAL', 'GENERAL'] }))
    assert.throws(() => validarConfiguracion({ ...CONFIG_INICIAL, muestraMinima: 0 }))
})
