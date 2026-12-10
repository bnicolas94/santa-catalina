import test from 'node:test'
import assert from 'node:assert/strict'
import { agruparRecurrencias, consolidarDetecciones, medirSenal, señalesOpinion } from './recurrencias'
import { identidadAspecto, identidadCategoria, tasasEfectividad, TRANSICIONES_OPORTUNIDAD, validarAccion, validarCierreOportunidad } from './oportunidades-reglas'
import { filtrosOportunidad } from './oportunidades-filtros'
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
    const consolidadas = consolidarDetecciones(grupos)
    assert.equal(consolidadas.filter(x => x.principal.senal.startsWith('C:')).length, 1)
    assert.deepEqual(consolidadas.find(x => x.principal.senal.startsWith('C:'))?.relacionadas.map(x => x.dimension).sort(), ['CANAL', 'GENERAL', 'MODALIDAD', 'SUCURSAL'])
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

test('una opinión de inocuidad activa una señal específica sin convertir todas las categorías en críticas', () => {
    const o = { ...opinion('riesgo', '2026-12-01', categoria('demora', 'Demora')), riesgoAlimentario: true }
    const señales = señalesOpinion(o as Opinion, config)
    assert.ok(señales.has('R:INOCUIDAD'))
    assert.ok(señales.has(`C:${identidadCategoria(o.categorias[0].categoria)}`))
    const grupos = agruparRecurrencias(asOpiniones([o]), config)
    assert.ok(grupos.some(x => x.senal === 'R:INOCUIDAD' && x.riesgo))
    assert.equal(grupos.some(x => x.senal.startsWith('C:')), false)
})

test('una señal de riesgo no propaga la bandera a categorías o aspectos de la misma opinión', () => {
    const opinionBase = opinion('riesgo-aislado', '2026-12-01', categoria('demora', 'Demora'))
    const riesgo = { ...opinionBase, riesgoAlimentario: true, respuestas: [{ valor: 1, pregunta: { codigo: 'puntualidad', texto: 'Puntualidad' } }] }
    const grupos = agruparRecurrencias(asOpiniones([riesgo]), config, false)
    assert.ok(grupos.some(g => g.senal === 'R:INOCUIDAD' && g.riesgo))
    assert.ok(grupos.filter(g => g.senal !== 'R:INOCUIDAD').every(g => !g.riesgo))
    assert.ok(grupos.some(g => g.senal === `C:${identidadCategoria(categoria('demora', 'Demora'))}` && !g.riesgo))
    assert.ok(grupos.some(g => g.senal === identidadAspecto('puntualidad', 'Puntualidad') && !g.riesgo))
})

test('la medición semántica incluye incidencias sin vínculo administrativo y cuenta opiniones distintas', () => {
    const a = opinion('vinculada', '2026-12-01')
    const b = opinion('sin-vincular', '2026-12-02')
    const c = opinion('otra-categoria', '2026-12-03', categoria('sabor', 'Sabor'))
    const clave = `C:${identidadCategoria(a.categorias[0].categoria)}`
    assert.deepEqual(medirSenal(asOpiniones([a, b, b, c]), clave, config.aspectosDisconformidad), { opiniones: 3, incidencias: 2 })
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
    assert.throws(() => validarAccion({ tipo: 'CORRECTIVA', descripcion: 'X', inicioPrevisto: '2026-12-10', fechaLimite: '2026-12-09' }))
    const acciones = [{ tipo: 'CORRECTIVA', estado: 'EJECUTADA', cancelacionMotivo: null }]
    assert.throws(() => validarCierreOportunidad(acciones, { resultado: 'PENDIENTE', conclusion: 'Aún no', oportunidadVersion: 3 }, 3, null))
    assert.throws(() => validarCierreOportunidad(acciones, { resultado: 'NO_EFECTIVA', conclusion: 'No funcionó', oportunidadVersion: 3 }, 3, null))
    assert.throws(() => validarCierreOportunidad(acciones, { resultado: 'EFECTIVA', conclusion: 'Funcionó', oportunidadVersion: 2 }, 3, null))
    assert.doesNotThrow(() => validarCierreOportunidad(acciones, { resultado: 'EFECTIVA', conclusion: 'Funcionó', oportunidadVersion: 3 }, 3, null))
    assert.throws(() => validarCierreOportunidad([{ tipo: 'CORRECTIVA', estado: 'CANCELADA', cancelacionMotivo: null }], { resultado: 'EFECTIVA', conclusion: 'Sí', oportunidadVersion: 3 }, 3, null))
    assert.doesNotThrow(() => validarCierreOportunidad([{ tipo: 'CORRECTIVA', estado: 'CANCELADA', cancelacionMotivo: 'Justificada' }], { resultado: 'PARCIAL', conclusion: 'Parcial', oportunidadVersion: 3 }, 3, 'Motivo documentado'))
})

test('configuración del motor se valida en servidor', () => {
    assert.equal(validarConfiguracion(CONFIG_INICIAL).recurrenciaCasos, 3)
    assert.equal(validarConfiguracion({ ...CONFIG_INICIAL, accionesProximasDias: 5 }).accionesProximasDias, 5)
    assert.throws(() => validarConfiguracion({ ...CONFIG_INICIAL, accionesProximasDias: 0 }))
    assert.throws(() => validarConfiguracion({ ...CONFIG_INICIAL, recurrenciaDimensiones: ['GENERAL', 'GENERAL'] }))
    assert.throws(() => validarConfiguracion({ ...CONFIG_INICIAL, muestraMinima: 0 }))
})

test('sin GENERAL separa Gutiérrez y Villa Elisa y evita duplicados técnicos por modalidad', () => {
    const gut = ['g1', 'g2', 'g3'].map(id => ({ ...opinion(id, '2026-12-01', categoria('demora', 'Demora'), 'gutierrez'), modalidad: 'RETIRO' }))
    const ve = ['v1', 'v2', 'v3'].map(id => ({ ...opinion(id, '2026-12-01', categoria('demora', 'Demora'), 'villa-elisa'), modalidad: 'DELIVERY' }))
    const grupos = agruparRecurrencias(asOpiniones([...gut, ...ve]), { ...config, recurrenciaDimensiones: ['SUCURSAL', 'MODALIDAD'] })
    const consolidadas = consolidarDetecciones(grupos)
    assert.equal(consolidadas.length, 2)
    assert.deepEqual(consolidadas.map(c => c.principal.ubicacionId).sort(), ['gutierrez', 'villa-elisa'])
})

test('diferencia empresa, sucursal y modalidad cuando comparten evidencias parciales', () => {
    const gut = ['g1', 'g2', 'g3'].map(id => ({ ...opinion(id, '2026-12-01', categoria('demora', 'Demora'), 'gutierrez'), modalidad: 'RETIRO' }))
    const ve = ['v1', 'v2', 'v3'].map(id => ({ ...opinion(id, '2026-12-01', categoria('demora', 'Demora'), 'villa-elisa'), modalidad: 'RETIRO' }))
    const grupos = agruparRecurrencias(asOpiniones([...gut, ...ve]), { ...config, recurrenciaDimensiones: ['GENERAL', 'SUCURSAL', 'MODALIDAD'] })
    const consolidadas = consolidarDetecciones(grupos)
    // GENERAL y MODALIDAD:RETIRO comparten las 6 opiniones (se consolidan en GENERAL); cada sucursal conserva su oportunidad específica de 3 opiniones.
    assert.equal(consolidadas.length, 3)
    assert.equal(consolidadas[0].principal.dimension, 'GENERAL')
    assert.deepEqual(consolidadas[0].relacionadas.map(r => r.dimension).sort(), ['GENERAL', 'MODALIDAD'])
    assert.deepEqual(consolidadas.slice(1).map(c => c.principal.ubicacionId).sort(), ['gutierrez', 'villa-elisa'])
})

test('identidad de aspecto normaliza acentos y filtros excluyen secundarias', () => {
    assert.equal(identidadAspecto('presentacion', 'Presentación'), identidadAspecto('presentacion', 'presentacion'))
    const f1 = filtrosOportunidad(new URLSearchParams(''))
    assert.equal(f1.where.principalId, null)
    const f2 = filtrosOportunidad(new URLSearchParams('riesgo=pendientes'))
    assert.equal(f2.where.riesgoAlimentario, true)
    assert.deepEqual(f2.where.estado, { not: 'CERRADA' })
    assert.throws(() => validarCierreOportunidad([{ tipo: 'CORRECTIVA', estado: 'EJECUTADA', cancelacionMotivo: null }], { resultado: 'EVIDENCIA_INSUFICIENTE', conclusion: 'Sin muestra', oportunidadVersion: 2 }, 2, null))
    assert.doesNotThrow(() => validarCierreOportunidad([{ tipo: 'CORRECTIVA', estado: 'EJECUTADA', cancelacionMotivo: null }], { resultado: 'EVIDENCIA_INSUFICIENTE', conclusion: 'Sin muestra', oportunidadVersion: 2 }, 2, 'Cierre excepcional aprobado'))
})

test('cero incidencias medidas conserva un denominador, y N/D necesita indicar ausencia de criterio', () => {
    const real = medirSenal(asOpiniones([opinion('sin-incidencia', '2026-12-01', categoria('otra', 'Otro'))]),
        `C:${identidadCategoria(categoria('demora', 'Demora'))}`, config.aspectosDisconformidad)
    assert.deepEqual(real, { opiniones: 1, incidencias: 0 })
    const sinCriterio = medirSenal(asOpiniones([opinion('sin-criterio', '2026-12-01')]), null, config.aspectosDisconformidad)
    assert.deepEqual(sinCriterio, { opiniones: 1, incidencias: 0 })
    assert.equal(tasasEfectividad({ opiniones: real.opiniones, incidencias: real.incidencias, dias: 7 },
        { opiniones: 1, incidencias: 0, dias: 7 }, 1).tasaAntes, 0, 'Un cero con criterio y denominador válido es medible')
})
