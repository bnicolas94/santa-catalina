import assert from 'node:assert/strict'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { encode } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'
import { CONFIG_INICIAL } from '@/lib/voz-cliente/inicial'

const destination = new URL(process.env.DATABASE_URL ?? '')
assert.equal(destination.hostname, 'host.docker.internal')
assert.equal(destination.port, '55433')
assert.equal(destination.pathname, '/voz_stage6423_linux')
const base = 'http://127.0.0.1:3183/api/voz-cliente'

async function main() {
    const actor = await prisma.empleado.create({ data: { nombre: 'Preflight sintético', rol: 'ADMIN' } })
    const token = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { id: actor.id, rol: 'ADMIN' } })
    const ip = '127.66.' + parseInt(actor.id.slice(0, 2), 16) + '.' + parseInt(actor.id.slice(2, 4), 16)
    async function post(path: string, data: unknown, administrative = false) {
        const headers = new Headers({ 'Content-Type': 'application/json', 'X-Real-IP': ip })
        if (administrative) headers.set('Cookie', '__Secure-next-auth.session-token=' + token)
        else { assert.equal(headers.has('Cookie'), false); assert.equal(headers.has('Authorization'), false) }
        // fetch de Node no mantiene un cookie jar ni sesión entre solicitudes.
        return fetch(base + path, { method: 'POST', headers, body: JSON.stringify(data), redirect: 'manual' })
    }
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: { ...CONFIG_INICIAL, formularioLibreHabilitado: true, formularioVinculadoHabilitado: true } } })
    for (const [clave, config] of [
        ['google-sheets:caja:config:v1', { activo: false, spreadsheetId: 'SINTETICO6425', hojas: [{ nombre: 'Pedidos_comunes', gid: '1' }] }],
        ['pedidos-online:excel:config:v1', { activo: false, spreadsheetId: 'SINTETICO6425', gid: '2' }],
    ] as const) await prisma.configuracionGlobal.upsert({ where: { clave }, create: { clave, valor: JSON.stringify(config) }, update: { valor: JSON.stringify(config) } })
    const order = 'PREFLIGHT-' + randomUUID()
    fs.writeFileSync('/work/6425-order', order)
    fs.writeFileSync('/work/6425-mode', 'ok')
    const search = await post('/invitaciones/pedidos', { desde: '2026-12-01', hasta: '2026-12-31' }, true)
    assert.equal(search.status, 200)
    const selected = (await search.json()).pedidos.find((p: { externalId: string }) => p.externalId === order)
    assert.ok(selected?.vinculable && selected.version)
    const identity = { spreadsheetId: selected.spreadsheetId, hoja: selected.hoja, externalId: order }
    const snapshots = () => prisma.vozPedidoExterno.count({ where: identity })
    const totalInvites = await prisma.vozInvitacion.count()
    assert.equal(await snapshots(), 0)
    for (const mode of ['parcial', 'total']) {
        fs.writeFileSync('/work/6425-mode', mode)
        const response = await post('/invitaciones', { ...identity, version: selected.version }, true)
        assert.equal(response.status, 503)
        assert.equal(await snapshots(), 0)
        assert.equal(await prisma.vozInvitacion.count(), totalInvites)
        console.log(JSON.stringify({ scenario: 'pedido_valido_sin_invitacion', mode, http: 503, snapshotsAntes: 0, snapshotsDespues: 0, invitacionesNuevas: 0 }))
    }
    fs.writeFileSync('/work/6425-mode', 'ok')
    const issued = await post('/invitaciones', { ...identity, version: selected.version }, true)
    assert.equal(issued.status, 201)
    const invitation = await issued.json()
    const enlace = await prisma.vozEnlaceGeneral.create({ data: { codigo: randomUUID(), creadoPorId: actor.id } })
    const accesses = [
        { tipo: 'invitacion', token: new URL(invitation.enlace).pathname.split('/').at(-1)! },
        { tipo: 'libre' }, { tipo: 'enlace', codigo: enlace.codigo },
    ]
    for (const acceso of accesses) {
        const context = await post('/publico/contexto', acceso)
        assert.equal(context.status, 200)
        const body = await context.json()
        const before = await prisma.vozOpinion.count()
        const payload = { acceso, contextoFirmado: body.contextoFirmado, claveEnvio: randomUUID().replaceAll('-', ''), calificacion: 5, modalidad: 'DELIVERY', aspectos: {}, categorias: [], recompra: 'SI', contacto: { desea: false } }
        const received = await post('/publico/enviar', payload)
        assert.equal(received.status, 200)
        assert.equal(await prisma.vozOpinion.count(), before + 1)
        if (acceso.tipo === 'invitacion') {
            assert.equal((await post('/publico/enviar', payload)).status, 200)
            assert.equal((await post('/publico/enviar', { ...payload, claveEnvio: randomUUID().replaceAll('-', '') })).status, 409)
            assert.equal(await prisma.vozOpinion.count({ where: { invitacionId: invitation.invitacionId } }), 1)
            assert.ok((await prisma.vozInvitacion.findUniqueOrThrow({ where: { id: invitation.invitacionId } })).respondidaAt)
        }
        console.log(JSON.stringify({ scenario: 'cliente_anonimo', tipo: acceso.tipo, cookies: false, authorization: false, contexto: 200, recepcion: 200, persistidas: 1 }))
    }
}
main().catch(error => { console.error(error instanceof assert.AssertionError ? error.message : 'Fallo en comprobación residual'); process.exitCode = 1 }).finally(() => prisma.$disconnect())
