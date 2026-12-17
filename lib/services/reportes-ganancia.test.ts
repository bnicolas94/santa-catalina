import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calcularReportePedidosFuentes } from '@/lib/reportes/pedidos-online'
import { resumirGanancia } from './reportes-ganancia'

const cabecera = 'ID,Fecha/Hora,Nombre,Apellido,Telefono,Direccion,Producto,Modalidad,Estado,Fecha Entrega,Observaciones,Precio,Pago,Ubicacion,Cantidad'
const fila = (id: string, fecha: string, estado = 'Entregado', precio = '100') =>
    `${id},01/11/2026 10:00,Ana,Test,123,Calle,24 Jamón y Queso,Delivery,${estado},${fecha},,${precio},Efectivo,Gutierrez,24`
const reporte = (local: string[], online: string[] = []) => ({
    ...calcularReportePedidosFuentes([
        { origen: 'Pedidos_comunes', csv: [cabecera, ...local].join('\n') },
        { origen: 'Pedidos_online', csv: [cabecera, ...online].join('\n') },
    ], { desde: '2026-11-13', hasta: '2026-11-14', estado: 'entregado' }),
    actualizado: '2026-11-15T12:00:00Z',
})
const productos = [{ id: 'jq', nombre: 'Jamón y Queso', codigoInterno: 'JQ',
    presentaciones: [{ id: 'jq24', cantidad: 24 }],
    fichasTecnicas: [{ insumoId: 'pan', cantidadPorUnidad: 0.5, merma: 0, tipoConsumo: 'por_unidad',
        presentacionId: null, insumo: { nombre: 'pan', precioUnitario: 2, unidadMedida: 'kg' } }] }]

test('suma las dos hojas por entrega inclusive y descuenta recetas, gastos y mermas una vez', () => {
    const datos = reporte([fila('1', '13/11/2026'), fila('2', '12/11/2026'), fila('3', '14/11/2026', 'Pendiente')],
        [fila('1', '14/11/2026'), fila('4', '15/11/2026'), fila('5', '14/11/2026', 'Cancelado')])
    const r = resumirGanancia(datos, productos, 30.25, 10, 0)
    assert.equal(r.entregados, 2)
    assert.equal(r.mercaderia, 48)
    assert.equal(r.resultado, 111.75)
    assert.equal(r.parcial, false)
})

test('sin entregas conserva las pérdidas registradas', () => {
    assert.equal(resumirGanancia(reporte([]), [], 100, 12, 1).resultado, -112)
})

test('excluye duplicados y señala precios y costos incompletos', () => {
    const repetida = fila('1', '13/11/2026')
    const r = resumirGanancia(reporte([repetida, repetida, fila('2', '14/11/2026', 'Entregado', '')]), [], 0, 0, 0)
    assert.equal(r.ventas, 0)
    assert.equal(r.sinPrecio, 1)
    assert.equal(r.sinCosto, 1)
    assert.equal(r.duplicados, 1)
    assert.equal(r.parcial, true)
})
