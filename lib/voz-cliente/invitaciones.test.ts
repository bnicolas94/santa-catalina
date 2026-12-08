import assert from 'node:assert/strict'
import test from 'node:test'
import type { PrismaClient } from '@prisma/client'
import { crearInvitacionParaPedido } from './invitaciones'

test('dos emisiones simultáneas para el mismo pedido dejan una sola invitación', async () => {
    const invitaciones: Array<{ id: string; pedidoExternoId: string; tokenHash: string; venceAt: Date; enviadaAt: null; respondidaAt: null; revocadaAt: null }> = []
    let cola = Promise.resolve()
    const tx = {
        vozPedidoExterno: { upsert: async () => ({ id: 'pedido-1' }) },
        $queryRaw: async () => [{ id: 'pedido-1' }],
        vozOpinion: { findUnique: async () => null },
        vozFormularioVersion: { findFirst: async () => ({ id: 'formulario-v1' }) },
        vozInvitacion: {
            findFirst: async () => invitaciones.find(i => !i.revocadaAt && !i.respondidaAt && i.venceAt > new Date()) ?? null,
            create: async ({ data }: { data: { pedidoExternoId: string; tokenHash: string; venceAt: Date } }) => {
                const invitacion = { id: `inv-${invitaciones.length + 1}`, ...data, enviadaAt: null, respondidaAt: null, revocadaAt: null }
                invitaciones.push(invitacion)
                return invitacion
            },
        },
        vozAuditoria: { create: async () => ({}) },
    }
    const db = { $transaction: (fn: (value: never) => Promise<unknown>) => {
        const ejecucion = cola.then(() => fn(tx as never))
        cola = ejecucion.then(() => undefined, () => undefined)
        return ejecucion
    } } as unknown as Pick<PrismaClient, '$transaction'>
    const pedido = { spreadsheetId: 'sheet', hoja: 'Pedidos_online', externalId: '42', estadoFuente: 'Entregado' }
    const resultados = await Promise.allSettled([
        crearInvitacionParaPedido(pedido, 'admin', 7, db),
        crearInvitacionParaPedido(pedido, 'admin', 7, db),
    ])
    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1)
    assert.equal(resultados.filter(r => r.status === 'rejected').length, 1)
    assert.equal(invitaciones.length, 1)
    const exito = resultados.find(r => r.status === 'fulfilled')
    assert.equal(exito?.status, 'fulfilled')
    if (exito?.status === 'fulfilled') assert.notEqual(invitaciones[0].tokenHash, exito.value.token)
})

test('no invita pedidos que sólo tienen fecha prevista', async () => {
    await assert.rejects(crearInvitacionParaPedido({ spreadsheetId: 'sheet', hoja: 'Pedidos_comunes', externalId: '1', estadoFuente: 'Pendiente', fechaEntrega: '2026-12-08' }, 'admin', 7), /no figura como entregado/)
})
