import assert from 'node:assert/strict'
import test from 'node:test'
import { calcularEstadisticas, type OpinionEstadistica } from './panel-estadisticas'
import { leerFiltrosVoz, rangoVoz, whereVoz } from './panel-filtros'
import { validarCambioCaso, TRANSICIONES } from './panel-casos'
import { celdaCsv, generarCsv } from './panel-exportar'
import { canAccessPath } from '@/lib/access-control'

function opinion(id: string, fecha: string, estrellas: number, opciones: { sede?: string; modalidad?: string; tipo?: string; aspecto?: number | 'NO_APLICA'; motivo?: string; recompra?: string; caso?: string } = {}): OpinionEstadistica {
    return { id, createdAt: new Date(fecha), calificacion: estrellas, recompra: opciones.recompra ?? null, revisadaAt: null,
        riesgoAlimentario: false, ubicacionId: opciones.sede ?? null, modalidad: opciones.modalidad ?? null, prioridad: 'BAJA',
        ubicacion: opciones.sede ? { nombre: opciones.sede } : null, pedidoExterno: null, formulario: { numero: 1 },
        caso: opciones.caso ? { estado: opciones.caso, responsableId: null, createdAt: new Date(fecha), resueltaAt: opciones.caso === 'RESUELTA' ? new Date(Date.parse(fecha) + 7200000) : null, seguimientoAt: null } : null,
        respuestas: opciones.aspecto === undefined ? [] : [{ valor: opciones.aspecto, pregunta: { codigo: 'sabor', texto: 'Sabor del producto', tipo: 'ASPECTO' } }],
        categorias: opciones.motivo ? [{ categoria: { id: opciones.motivo, codigo: opciones.motivo, nombre: opciones.motivo, padreId: null } }] : [],
    } as OpinionEstadistica
}

test('períodos argentinos y semanas de lunes a domingo', () => {
    const ahora = new Date('2026-12-09T01:00:00Z') // martes 8 en Argentina
    assert.deepEqual(rangoVoz('hoy', '', '', ahora).desde, '2026-12-08')
    const semana = rangoVoz('semana', '', '', ahora)
    assert.equal(semana.desde, '2026-12-07')
    assert.equal(semana.hasta, '2026-12-13')
    assert.equal(semana.anteriorDesde, '2026-11-30')
    assert.equal(semana.anteriorHasta, '2026-12-01')
    assert.equal(semana.parcial, true)
    assert.equal(semana.comparacionEquivalente, true)
    const marzo = rangoVoz('mes', '', '', new Date('2026-03-31T15:00:00Z'))
    assert.equal(marzo.anteriorHasta, '2026-02-28')
    assert.equal(marzo.comparacionEquivalente, false)
    assert.throws(() => rangoVoz('personalizado', '2026-02-30', '2026-03-02', ahora))
})

test('filtros combinados conservan rango completo y aíslan búsqueda personal', () => {
    const f = leerFiltrosVoz(new URLSearchParams('periodo=personalizado&desde=2026-12-01&hasta=2026-12-09&sucursal=sin_identificar&calificacion=2&tipo=LIBRE&categoria=cat&estado=NUEVA&q=Ana'))
    const w = whereVoz(f)
    assert.equal(w.ubicacionId, null)
    assert.equal(w.calificacion, 2)
    assert.equal(w.tipo, 'LIBRE')
    assert.ok(JSON.stringify(w).includes('cat'))
    assert.ok(!JSON.stringify(w).includes('contactoNombre'))
    assert.ok(JSON.stringify(whereVoz(f, false, true)).includes('contactoNombre'))
    assert.ok(JSON.stringify(whereVoz(f, false, true)).includes('deseaContacto'))
    assert.ok(JSON.stringify(whereVoz(f, false, true)).includes('usarContactoPedido'))
    assert.equal((w.createdAt as { gte: Date }).gte.toISOString(), '2026-12-01T03:00:00.000Z')
})

test('promedios, denominadores, omisiones y período anterior', () => {
    const actual = [opinion('1', '2026-12-08T13:00:00Z', 5, { sede: 'Gutiérrez', aspecto: 5, recompra: 'SI', caso: 'RESUELTA', motivo: 'demora' }),
        opinion('2', '2026-12-08T16:00:00Z', 1, { sede: 'Villa Elisa', aspecto: 'NO_APLICA', recompra: 'NO', caso: 'NUEVA', motivo: 'demora' }),
        opinion('3', '2026-12-09T01:00:00Z', 3, { aspecto: 1, recompra: 'TAL_VEZ' })]
    const data = calcularEstadisticas(actual, [opinion('4', '2026-11-08T13:00:00Z', 4, { aspecto: 4 })], 'dia')
    assert.equal(data.kpis.promedio, 3)
    assert.equal(data.kpis.satisfechos.valor, 33.3)
    assert.equal(data.kpis.recompra.n, 3)
    assert.equal(data.kpis.horasResolucion.valor, 2)
    assert.equal(data.aspectos[0].n, 2)
    assert.equal(data.aspectos[0].promedio, 3)
    assert.equal(data.aspectos[0].variacion, -1)
    assert.equal(data.sucursales.find(s => s.nombre === 'Sucursal no identificada')?.total, 1)
    assert.equal(data.motivos[0].cantidad, 2)
    assert.equal(data.motivos[0].porcentajeReseñas, 100)
    assert.equal(data.recompra.reduce((n, x) => n + x.cantidad, 0), 3)
    assert.equal(data.evolucion.length, 1) // medianoche UTC sigue siendo 8 de diciembre argentino
    assert.equal(calcularEstadisticas([], [], 'semana').kpis.promedio, null)
    assert.equal(calcularEstadisticas([], [], 'semana', ['Gutiérrez']).sucursales.find(s => s.nombre === 'Gutiérrez')?.total, 0)
})

test('los aspectos de versiones distintas no se mezclan en el promedio ni la variación', () => {
    const primera = opinion('v1', '2026-12-08T13:00:00Z', 5, { aspecto: 5 })
    const segunda = { ...opinion('v2', '2026-12-08T14:00:00Z', 5, { aspecto: 1 }), formulario: { numero: 2 } }
    const datos = calcularEstadisticas([segunda], [primera], 'dia')
    assert.equal(datos.aspectos[0].version, 2)
    assert.equal(datos.aspectos[0].promedio, 1)
    assert.equal(datos.aspectos[0].variacion, null)
})

test('transiciones, justificación y consentimiento de negocio', () => {
    assert.deepEqual(TRANSICIONES.RESUELTA, ['EN_GESTION'])
    assert.throws(() => validarCambioCaso({ version: 1, estado: 'NUEVA' }, 'RESUELTA', 'BAJA'))
    assert.throws(() => validarCambioCaso({ version: 1, estado: 'EN_GESTION' }, 'RESUELTA', 'BAJA'))
    assert.throws(() => validarCambioCaso({ version: 1, prioridad: 'CRITICA' }, 'NUEVA', 'BAJA'))
    assert.equal(validarCambioCaso({ version: 2, estado: 'EN_GESTION', justificacion: 'Reapertura solicitada' }, 'RESUELTA', 'BAJA').estadoNuevo, 'EN_GESTION')
    assert.throws(() => validarCambioCaso({ version: 1, estado: 'RESUELTA' }, 'EN_GESTION', 'BAJA'))
})

test('CSV neutraliza fórmulas en campos aportados por clientes', () => {
    for (const x of ['=1+1', '+cmd', '-2+3', '@SUM(1)', '  =HYPERLINK(1)']) assert.ok(celdaCsv(x).startsWith('"\''))
    assert.ok(generarCsv(['Texto'], [['=1+1']]).includes("' =") === false)
    assert.ok(generarCsv(['Texto'], [['=1+1']]).includes("'=1+1"))
})

test('permisos del panel y nuevas APIs', () => {
    for (const ruta of ['/voz-cliente', '/api/voz-cliente/metadatos', '/api/voz-cliente/exportar']) {
        assert.equal(canAccessPath(ruta, { rol: 'ADMIN' }), true)
        assert.equal(canAccessPath(ruta, {}), false)
    }
    assert.equal(canAccessPath('/api/voz-cliente/opiniones/abc', { permisos: { permisoVozCasos: true } }), true)
    assert.equal(canAccessPath('/api/voz-cliente/casos/abc/compensaciones', { permisos: { permisoVozVer: true } }), false)
})
