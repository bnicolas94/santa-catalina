import assert from 'node:assert/strict'
import { crearServicioPedidos } from '@/lib/voz-cliente/pedidos-externos-servicio'
import type { PedidoLeido } from '@/lib/voz-cliente/pedidos-externos'
import { prisma } from '@/lib/prisma'
import { randomUUID } from 'node:crypto'
import { encode } from 'next-auth/jwt'
import { obtenerContextoPublico, enviarOpinionPublica } from '@/lib/voz-cliente/publico'
import { crearInvitacionParaPedido } from '@/lib/voz-cliente/invitaciones'
import { ejecutarRecurrencias } from '@/lib/voz-cliente/recurrencias'
import { pngQr, svgQr } from '@/lib/voz-cliente/enlaces-qr'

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
  console.log(JSON.stringify({ parcial: 'revalidación bloqueada', caida: 'captura bloqueada' }))
  const u = new URL(process.env.DATABASE_URL ?? '')
  assert.ok(['127.0.0.1', 'host.docker.internal'].includes(u.hostname)); assert.equal(u.port, '55433'); assert.equal(u.pathname, '/voz_stage6423_linux')
  const admin = await prisma.empleado.create({ data: { nombre: 'Externo sintético', rol: 'ADMIN', activo: true } })
  const token = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { id: admin.id, rol: 'ADMIN' } })
  const enlace = await prisma.vozEnlaceGeneral.create({ data: { codigo: randomUUID(), creadoPorId: admin.id } })
  for (const mode of ['parcial', 'total', 'credenciales', 'timeout']) {
    const invitation = await crearInvitacionParaPedido({ spreadsheetId: 'sintetico6424', hoja: 'Pedidos_online', externalId: randomUUID(), estadoFuente: 'Entregado', huellaFuente: 'a'.repeat(64) }, admin.id, 7, prisma, { reemitir: false, confirmarEntrega: false, productos: [] })
    const servicio = crearServicioPedidos(async () => [
      { spreadsheetId: 'sintetico', hoja: 'Pedidos_comunes', gid: '1' },
      { spreadsheetId: 'sintetico', hoja: 'Pedidos_online', gid: '2' },
    ], async fuente => {
      if (mode === 'parcial' && fuente.hoja === 'Pedidos_comunes') return { pedidos: [pedido], sinIdentificador: 0 }
      if (mode === 'timeout') await new Promise(resolve => setTimeout(resolve, 30))
      throw new Error(mode === 'credenciales' ? '401 credencial sintética inválida' : mode === 'timeout' ? 'Timeout simulado' : 'Fuente sintética indisponible')
    })
    const before = await prisma.vozInvitacion.count()
    await assert.rejects(servicio.revalidar({ spreadsheetId: 'sintetico', hoja: 'Pedidos_online', externalId: '1' }, 'version'), { status: 503 })
    assert.equal(await prisma.vozInvitacion.count(), before)
    // Operaciones reales de PostgreSQL mientras el lector simulado permanece caído.
    const accesos = [{ tipo: 'libre' }, { tipo: 'invitacion', token: invitation.token }, { tipo: 'enlace', codigo: enlace.codigo }]
    const initial = await prisma.vozOpinion.count()
    for (const acceso of accesos) {
      const context = await obtenerContextoPublico(acceso)
      await enviarOpinionPublica({ acceso, contextoFirmado: context.publico.contextoFirmado, claveEnvio: randomUUID().replaceAll('-', ''), calificacion: 5, modalidad: 'DELIVERY', aspectos: {}, categorias: [], recompra: 'SI', contacto: { desea: false } })
    }
    assert.equal(await prisma.vozOpinion.count(), initial + 3)
    assert.ok((await prisma.vozInvitacion.findUniqueOrThrow({ where: { id: invitation.invitacionId } })).respondidaAt)
    for (const path of ['/opiniones', '/casos', '/oportunidades', '/resumen', '/exportar?tipo=resenas', '/oportunidades/exportar', '/invitaciones/gestion?csv=enlaces']) {
      const response = await fetch('http://127.0.0.1:3183/api/voz-cliente' + path, { headers: { Cookie: '__Secure-next-auth.session-token=' + token } })
      assert.equal(response.status, 200, path); assert.ok((await response.text()).length > 0, path)
    }
    const url = 'https://app.santacatalina.online/opinion/e/' + enlace.codigo
    assert.ok((await pngQr(url)).length > 0); assert.match(await svgQr(url), /<svg/)
    await ejecutarRecurrencias('MANUAL', admin.id)
    assert.ok(await prisma.vozOpinion.count({ where: { createdAt: { lt: new Date() } } }) >= initial + 3)
    console.log(JSON.stringify({ mode, nuevasInvitacionesBloqueadas: true, opinionesPersistidas: 3, historicas: true, casos: true, oportunidades: true, estadisticas: true, exportaciones: true, recurrencias: true, qr: true }))
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => prisma.$disconnect())
