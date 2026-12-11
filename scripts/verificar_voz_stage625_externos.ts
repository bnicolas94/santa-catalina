import assert from 'node:assert/strict'
import { crearServicioPedidos } from '@/lib/voz-cliente/pedidos-externos-servicio'
import type { PedidoLeido } from '@/lib/voz-cliente/pedidos-externos'

const pedido: PedidoLeido = { spreadsheetId: 'local', hoja: 'Pedidos_online', externalId: '1', fechaCompra: '2026-12-10', fechaEntrega: '2026-12-10', ubicacionTexto: 'Local', modalidad: 'DELIVERY', canal: 'Online', productos: { texto: 'Prueba', cantidad: 1, lineas: [] }, estadoFuente: 'Entregado', huellaFuente: 'ficticia', nombre: 'Cliente', telefono: '' }
const filtros = { desde: '2026-12-01', hasta: '2026-12-31', campoFecha: 'compra' as const, modalidad: '', sucursal: '', referencia: '', canal: '', contacto: '', pagina: 1, limite: 25 }

async function main() {
  const parcial = crearServicioPedidos(async () => [
    { spreadsheetId: 'local', hoja: 'Pedidos_comunes', gid: '1' },
    { spreadsheetId: 'local', hoja: 'Pedidos_online', gid: '2' },
  ], async fuente => {
    if (fuente.hoja === 'Pedidos_online') throw new Error('Sheets indisponible')
    return { pedidos: [pedido], sinIdentificador: 0 }
  })
  const parcialResultado = await parcial.consultar(filtros)
  assert.equal(parcialResultado.parcial, true)
  assert.equal(parcialResultado.pedidos.length, 1)
  await assert.rejects(parcial.revalidar({ spreadsheetId: 'local', hoja: 'Pedidos_online', externalId: '1' }, 'version'), /FUENTE_INDISPONIBLE/)

  const caida = crearServicioPedidos(async () => [{ spreadsheetId: 'local', hoja: 'Pedidos_online', gid: '2' }], async () => { throw new Error('fuente caída') })
  await assert.rejects(caida.consultar(filtros), /No se pudo leer ninguna fuente/)
  await assert.rejects(caida.fotografiar({ spreadsheetId: 'local', hoja: 'Pedidos_online', externalId: '1' }), /No se pudo leer ninguna fuente/)
  console.log(JSON.stringify({ parcial: 'opiniones históricas siguen consultables', caida: 'nueva captura bloqueada' }))
}

main().catch(error => { console.error(error); process.exitCode = 1 })
