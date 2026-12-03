import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calcularReportePedidosFuentes } from './pedidos-online'
import { calcularCapacidadProductiva, validarFiltrosCapacidad, type FiltrosCapacidad, type LoteCapacidad } from './capacidad-productiva'

const desde = '2026-09-01', hasta = '2026-09-07'
const cabecera = 'ID,Fecha/Hora,Nombre,Apellido,Telefono,Direccion,Producto,Modalidad,Estado,Fecha Entrega,Observaciones,Precio,Pago,Ubicacion,Cantidad'
function fila(id: string, dia: string, producto: string, cantidad: number, modalidad = 'Retiro', ubicacion = 'Villa Elisa', precio = '1000', observaciones = '') {
    const fecha = `${dia.slice(8)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`
    return [id, `${fecha} 10:00`, 'Ana', 'Pérez', '123', 'Calle 1', producto, modalidad, 'Entregado', fecha, observaciones, precio, 'Efectivo', ubicacion, cantidad]
        .map(valor => `"${String(valor).replace(/"/g, '""')}"`).join(',')
}
function lote(id: string, dia: string, cantidad: number, producidas = 1, rechazadas = 0, estado = 'en_camara'): LoteCapacidad {
    return { id, fechaProduccion: new Date(`${dia}T00:00:00Z`), estado, unidadesProducidas: producidas,
        unidadesRechazadas: rechazadas, distribucion: [{ presentacionId: `jq${cantidad}` }], movimientosProducto: [],
        ubicacion: { nombre: 'Gutiérrez', tipo: 'FABRICA' },
        producto: { id: 'jq', nombre: 'Jamón y Queso', codigoInterno: 'JQ', planchasPorPaquete: 6,
            presentaciones: [{ id: 'jq24', cantidad: 24 }, { id: 'jq48', cantidad: 48 }] } }
}
function reporte(filas: string[], lotes: LoteCapacidad[] = [], filtros: FiltrosCapacidad = { desde, hasta }, errorFuentePedidos?: string) {
    const pedidos = { ...calcularReportePedidosFuentes([{ origen: 'Pedidos_comunes', csv: [cabecera, ...filas].join('\n') },
        { origen: 'Pedidos_online', csv: cabecera }], { desde: filtros.desde, hasta: filtros.hasta, todos: true, auditar: true }), actualizado: '2026-09-08T00:00:00Z' }
    return calcularCapacidadProductiva({ filtros, lotes, pedidos,
        productos: [{ nombre: 'Jamón y Queso', codigoInterno: 'JQ', presentaciones: [{ cantidad: 24 }, { cantidad: 48 }] },
            { nombre: 'Surtido Clásico', codigoInterno: 'CLA', presentaciones: [{ cantidad: 48 }] }],
        sedes: [{ clave: 'villa elisa', nombre: 'Villa Elisa' }, { clave: 'gutierrez', nombre: 'Gutiérrez' }],
        variantes: [{ codigo: 'tom', nombre: 'Tomate' }, { codigo: 'atun', nombre: 'Atún' }], actualizado: pedidos.actualizado,
        errorFuentePedidos })
}

test('convierte presentaciones reales, usa aptos y excluye lotes activos y cancelados', () => {
    const r = reporte([], [lote('48', desde, 48, 2, 1), lote('24', desde, 24, 1),
        lote('cancelado', desde, 48, 100, 0, 'cancelado'), lote('activo', desde, 48, 100, 0, 'en_produccion')])
    assert.equal(r.resumen[0].registrado.planchas, 9)
    assert.equal(r.resumen[0].registrado.sandwiches, 72)
    assert.equal(r.resumen[0].registrado.bruto, 15)
    assert.equal(r.resumen[0].registrado.rechazos, 6)
})

test('la composición diaria conserva exactamente el mix del período para CAP-003', () => {
    const r = reporte([fila('villa', desde, '48 Jamon y Queso', 48)], [lote('48', desde, 48, 2)])
    for (const c of r.composicion) assert.equal(r.composicionDiaria.filter(d => d.unidad === c.unidad && d.familia === c.familia).reduce((s,d) => s+d.planchas, 0), c.planchas)
})

test('no duplica estándar de Gutiérrez y asigna personalizados, delivery y retiro de Villa Elisa', () => {
    const r = reporte([
        fila('estandar', desde, '48 Jamon y Queso', 48, 'Retiro', 'Gutiérrez'),
        fila('personal', desde, 'Personalizado x16 (2 planchas)', 16, 'Retiro', 'Gutiérrez', ''),
        fila('delivery', desde, 'Personalizado x8 (1 plancha)', 8, 'Delivery', 'Villa Elisa'),
        fila('villa', desde, '48 Jamon y Queso', 48),
    ], [lote('real', desde, 48)])
    assert.equal(r.resumen[0].total.planchas, 6)
    assert.equal(r.resumen[1].total.planchas, 3)
    assert.equal(r.resumen[2].total.planchas, 6)
    assert.equal(r.resumen[3].total.planchas, 9)
    assert.equal(r.resumen[4].total.planchas, 15)
})

test('reasigna lotes administrativos de Villa Elisa a Gutiérrez con incidencia', () => {
    const administrativo = lote('villa', desde, 48)
    administrativo.ubicacion.nombre = 'Villa Elisa'
    const r = reporte([], [administrativo])
    assert.equal(r.resumen[0].registrado.planchas, 6)
    assert.equal(r.resumen[2].total.planchas, 0)
    assert.ok(r.incidencias.some(i => i.id === 'villa' && i.motivo.includes('atribuida a Gutiérrez')))
})

test('24 JQ armado desde 48 queda como referencia no aditiva', () => {
    const r = reporte([fila('mitad', desde, '24 Jamon y Queso', 24, 'Retiro', 'Gutiérrez')], [lote('real', desde, 48)])
    assert.equal(r.resumen[0].total.planchas, 6)
    assert.deepEqual(r.referenciaJq24, { paquetes: 1, planchas: 3, sandwiches: 24 })
    assert.equal(r.composicion.find(c => c.familia === '24 Jamón y Queso'), undefined)
})

test('desglosa mixtos por componente; precio y ficha ausentes no excluyen volumen; duplicados no suman', () => {
    const mixto = fila('mixto', desde, '48 Jamon y Queso + 48 Surtido Clasico', 96, 'Retiro', 'Villa Elisa', '')
    const duplicado = fila('dup', desde, '48 Jamon y Queso', 48)
    const r = reporte([mixto, duplicado, duplicado])
    assert.equal(r.resumen[2].total.planchas, 12)
    assert.equal(r.composicion.find(c => c.familia === '48 Jamón y Queso')?.planchas, 6)
    assert.equal(r.composicion.find(c => c.familia === '48 Clásicos')?.planchas, 6)
    assert.ok(r.incidencias.some(i => i.id === 'dup' && i.motivo.includes('duplicado')))
})

test('audita ubicaciones, productos y conversiones ambiguas sin crear ceros', () => {
    const ambiguo = lote('inferido', desde, 48)
    ambiguo.distribucion = null
    const r = reporte([
        fila('ubicacion', desde, '48 Jamon y Queso', 48, 'Retiro', 'Desconocida'),
        fila('producto', desde, '48 Otro producto', 48),
    ], [ambiguo])
    assert.ok(r.incidencias.some(i => i.id === 'inferido' && i.motivo.includes('estimada')))
    assert.ok(r.incidencias.some(i => i.id === 'ubicacion'))
    assert.ok(r.incidencias.some(i => i.id === 'producto'))
    assert.equal(r.dias[1].empresa, null)
    assert.equal(r.dias[1].calidad, 'sin cobertura verificable')
})

test('separa la fecha de entrega inválida y no inventa una fecha productiva', () => {
    const invalida = fila('fecha', desde, '48 Jamon y Queso', 48).replace(',"01/09/2026",', ',"31/02/2026",')
    const r = reporte([invalida])
    assert.equal(r.resumen[4].total.planchas, 0)
    assert.ok(r.incidencias.some(i => i.id === 'fecha' && i.motivo.includes('Fecha de entrega')))
    assert.equal(r.dias[0].empresa, null)
})

test('un fallo de pedidos marca el consolidado incompleto y deja traza de auditoría', () => {
    const r = reporte([], [lote('real', desde, 48)], { desde, hasta }, 'No se pudieron leer las hojas de pedidos')
    assert.equal(r.completo, false)
    assert.equal(r.resumen[0].registrado.planchas, 6)
    assert.ok(r.incidencias.some(i => i.origen.includes('Pedidos_online') && i.motivo.includes('No se pudieron leer')))
})

test('mezcla sabores comunes y premium por plancha sin duplicar el componente', () => {
    const r = reporte([fila('sabores', desde, '16 Surtidos Elegidos', 16, 'Retiro', 'Villa Elisa', '',
        'Sabores (16): 8x Tomate + 8x Atun')])
    assert.equal(r.resumen[2].total.planchas, 2)
    assert.equal(r.composicion.find(c => c.familia === 'Elegidos comunes')?.planchas, 1)
    assert.equal(r.composicion.find(c => c.familia === 'Premium')?.planchas, 1)
    assert.equal(r.composicion.reduce((n, c) => n + c.planchas, 0), 2)
})

test('recupera ventas rápidas con una línea Turno antes del bloque validado', () => {
    const producto = 'Turno: Mañana\n\n=== SABORES PERSONALIZADOS ===\n• Tomate: 1 plancha (8 sándwiches)\n• Atún: 1 plancha (8 sándwiches)'
    const r = reporte([fila('rapida', desde, producto, 16)])
    assert.equal(r.resumen[2].total.planchas, 2)
    assert.equal(r.composicion.find(c => c.familia === 'Premium')?.planchas, 1)
    assert.ok(!r.incidencias.some(i => i.id === 'rapida' && i.motivo.includes('cantidad inválidos')))
})

test('cuenta sólo el bloque válido tras una nota libre y deja incidencia', () => {
    const producto = 'Turno: Tarde\nTORTA 24X24\n=== SABORES PERSONALIZADOS ===\n• Tomate: 1 plancha (8 sándwiches)\n• Atún: 1 plancha (8 sándwiches)'
    const r = reporte([fila('nota', desde, producto, 16)])
    assert.equal(r.resumen[2].total.planchas, 2)
    assert.ok(r.incidencias.some(i => i.id === 'nota' && i.motivo.includes('Nota libre')))
    assert.equal(r.composicion.find(c => c.familia === 'Premium')?.planchas, 1)
})

test('un bloque libre cuya suma no coincide con Cantidad permanece excluido', () => {
    const producto = 'Turno: Tarde\nTORTA 24X24\n=== SABORES PERSONALIZADOS ===\n• Tomate: 1 plancha (8 sándwiches)'
    const r = reporte([fila('incoherente', desde, producto, 16)])
    assert.equal(r.resumen[2].total.planchas, 0)
    assert.ok(r.incidencias.some(i => i.id === 'incoherente' && i.motivo.includes('cantidad inválidos')))
})

test('consolida máximos por fecha y conserva igualdad diaria y semanal', () => {
    const r = reporte([fila('villa', '2026-09-02', '48 Jamon y Queso', 48)], [lote('real', desde, 48, 2)])
    assert.equal(r.estadisticas.maximo, 12)
    assert.equal(r.estadisticas.fechaMaximo, desde)
    assert.equal(r.dias.reduce((n, d) => n + (d.empresa?.planchas ?? 0), 0), r.semanal.reduce((n, s) => n + s.planchas, 0))
    assert.equal(r.resumen[3].total.planchas, r.resumen[0].total.planchas + r.resumen[1].total.planchas)
    assert.equal(r.estadisticas.mejor3, null)
})

test('filtra unidad y origen sin arrastrar incidencias asignadas a otra fuente', () => {
    const ambiguo = lote('inferido', desde, 48)
    ambiguo.distribucion = null
    const r = reporte([fila('villa', desde, '48 Jamon y Queso', 48)], [ambiguo],
        { desde, hasta, unidad: 'villa_elisa', origen: 'estimado' })
    assert.equal(r.resumen[2].total.planchas, 6)
    assert.equal(r.resumen[0].total.planchas, 0)
    assert.ok(!r.incidencias.some(i => i.id === 'inferido'))
})

test('valida rangos, unidades y origen en el backend', () => {
    assert.throws(() => validarFiltrosCapacidad({ desde: `${desde}T00:00:00Z`, hasta }))
    assert.throws(() => validarFiltrosCapacidad({ desde: '2026-09-08', hasta: desde }))
    assert.throws(() => validarFiltrosCapacidad({ desde, hasta: '2028-09-01' }))
    assert.throws(() => validarFiltrosCapacidad({ desde, hasta, unidad: 'otra' as never }))
    assert.throws(() => validarFiltrosCapacidad({ desde, hasta, origen: 'desconocido' as never }))
})
