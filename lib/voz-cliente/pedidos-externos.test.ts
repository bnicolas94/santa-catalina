import assert from 'node:assert/strict'
import test from 'node:test'
import type { prisma } from '@/lib/prisma'
import { canAccessPath } from '@/lib/access-control'
import { leerPedidos, validarConsultaPedidos } from './pedidos-externos'
import { crearServicioPedidos } from './pedidos-externos-servicio'
import { filasAcciones, valorMedicion } from './oportunidades-exportar'

process.env.VOZ_PEDIDOS_SECRET = 'secreto-ficticio-para-pruebas'

const fuentes = ['Pedidos_comunes', 'Pedidos_online'].map((hoja, i) => ({ hoja, gid: String(i), spreadsheetId: 'prueba' }))
const cabecera = 'ID;Fecha/Hora;Fecha Entrega;Nombre;Teléfono;Producto;Cantidad;Ubicación;Modalidad;Estado;Canal'
const entregada = (id: string) => fila(id).replace('Pendiente', 'Entregado')
const fila = (id: string) => `${id};10/12/2026 10:00;11/12/2026;Cliente de prueba;2215550123;Jamón y queso;24;Villa Elisa;Retiro;Pendiente;Web`
const csv = (...filas: string[]) => [cabecera, ...filas].join('\n')
const filtros = validarConsultaPedidos({ desde: '2026-12-10', hasta: '2026-12-10', sucursal: 'villa elisa', canal: 'web', modalidad: 'RETIRO', contacto: '5550123', limite: 1 })

test('lee dos hojas, conserva IDs y aplica filtros, privacidad y paginación', async () => {
    const servicio = crearServicioPedidos(async () => fuentes, async f => leerPedidos(csv(fila(f.gid), fila('repetido'), ';dato incompleto'), f))
    const primera = await servicio.consultar(filtros)
    assert.equal(primera.total, 4)
    assert.equal(primera.fuentes[0].sinIdentificador, 1)
    assert.equal(primera.pedidos[0].productos.cantidad, 24)
    assert.equal(primera.pedidos[0].estadoFuente, 'Pendiente')
    assert.doesNotMatch(JSON.stringify(primera), /Cliente de prueba|2215550123/)
    const ambiguos = await servicio.consultar({ ...filtros, referencia: 'repetido', limite: 10 })
    assert.equal(ambiguos.total, 2)
    assert.ok(ambiguos.pedidos.every(p => !p.vinculable))
    assert.notDeepEqual((await servicio.consultar({ ...filtros, pagina: 2 })).pedidos, primera.pedidos)
    assert.equal((await servicio.consultar({ ...filtros, referencia: 'ausente' })).total, 0)
})

test('distingue caída parcial y completa y bloquea nuevas capturas ambiguas', async () => {
    let caidas = 1
    const db = { vozPedidoExterno: { findUnique: async () => null } } as unknown as Pick<typeof prisma, 'vozPedidoExterno'>
    const servicio = crearServicioPedidos(async () => fuentes, async f => {
        if (Number(f.gid) < caidas) throw new Error('Timeout')
        return leerPedidos(csv(entregada('1')), f)
    }, db)
    const ref = { spreadsheetId: 'prueba', hoja: 'Pedidos_online', externalId: '1' }
    const parcial = await servicio.consultar(filtros)
    assert.equal(parcial.parcial, true)
    assert.equal(parcial.pedidos[0].vinculable, false)
    await assert.rejects(servicio.fotografiar(ref), /indisponible/)
    caidas = 2
    await assert.rejects(servicio.consultar(filtros), /ninguna fuente/)
    caidas = 0
    await assert.rejects(servicio.fotografiar(ref), /ID_AMBIGUO/)
})

test('una fila desplazada conserva identidad y la fotografía sobrevive a cambios y caída', async () => {
    let datos = csv(entregada('001'))
    let guardada: unknown
    const db = { vozPedidoExterno: { findUnique: async () => guardada ?? null,
        upsert: async ({ create, update }: { create: unknown; update: unknown }) => {
            assert.deepEqual(update, {})
            return guardada ??= create
        } } } as unknown as Pick<typeof prisma, 'vozPedidoExterno'>
    const servicio = crearServicioPedidos(async () => fuentes, async f => {
        if (!datos) throw new Error('Timeout')
        return leerPedidos(f.gid === '0' ? datos : csv(), f)
    }, db)
    const original = leerPedidos(datos, fuentes[0]).pedidos[0]
    datos = csv(fila('otra'), entregada('001'))
    assert.equal(leerPedidos(datos, fuentes[0]).pedidos[1].huellaFuente, original.huellaFuente)
    const ref = { spreadsheetId: 'prueba', hoja: 'Pedidos_comunes', externalId: '001' }
    const foto = await servicio.fotografiar(ref)
    assert.doesNotMatch(JSON.stringify(foto), /Cliente de prueba|2215550123/)
    datos = csv(fila('001').replace('Pendiente', 'Cancelado'))
    assert.deepEqual(await servicio.fotografiar(ref), foto)
    datos = ''
    assert.deepEqual(await servicio.fotografiar(ref), foto)
})

test('la consulta de pedidos exige Gestión de invitaciones', () => {
    const ruta = '/api/voz-cliente/invitaciones/pedidos'
    assert.equal(canAccessPath(ruta, { rol: 'OPERARIO', permisos: { permisoVozVer: true } }), false)
    assert.equal(canAccessPath(ruta, { rol: 'OPERARIO', permisos: { permisoVozInvitaciones: true } }), true)
})

test('CSV conserva cero, muestra N/D y exporta acciones consolidadas una vez', () => {
    assert.equal(valorMedicion(false, 0), 'N/D')
    assert.equal(valorMedicion(true, 0), 0)
    const accion = { id: 'a', tipo: 'PREVENTIVA', descripcion: 'Control', estado: 'PENDIENTE',
        responsableId: null, area: null, fechaLimite: null, ejecutadaAt: null }
    const filas = filasAcciones([{ id: 'principal', acciones: [], relacionadas: [
        { id: 'secundaria', acciones: [accion, accion] },
    ] }])
    assert.equal(filas.length, 1)
    assert.equal(filas[0][0], 'principal')
    assert.equal(filas[0][8], 'secundaria')
})

test('rechaza una selección cuando cambia el contacto o el pedido se cancela', async () => {
    process.env.VOZ_PEDIDOS_SECRET = 'secreto-ficticio-para-pruebas'
    let filaWeb = fila('uno').replace('Pendiente', 'Entregado')
    const servicio = crearServicioPedidos(async () => fuentes, async f => leerPedidos(f.gid === '1' ? csv(filaWeb) : csv(), f))
    const seleccion = (await servicio.consultar(filtros)).pedidos[0]
    const referencia = { spreadsheetId: seleccion.spreadsheetId, hoja: seleccion.hoja, externalId: seleccion.externalId }
    await servicio.revalidar(referencia, seleccion.version!)
    filaWeb = filaWeb.replace('2215550123', '2215550456')
    await assert.rejects(servicio.revalidar(referencia, seleccion.version!), /PEDIDO_MODIFICADO/)
    filaWeb = filaWeb.replace('Entregado', 'Cancelado')
    await assert.rejects(servicio.revalidar(referencia, seleccion.version!), /PEDIDO_CANCELADO/)
})
