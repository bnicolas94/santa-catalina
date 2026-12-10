import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { crearInvitacionParaPedido } from '@/lib/voz-cliente/invitaciones'
import { enviarOpinionPublica, obtenerContextoPublico } from '@/lib/voz-cliente/publico'
import { CONFIG_INICIAL } from '@/lib/voz-cliente/inicial'
import { estadoInvitacion, hashToken } from '@/lib/voz-cliente/reglas'

async function main() {
    const url = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(url.hostname, '127.0.0.1')
    assert.equal(url.port, '55433')
    assert.equal(url.pathname, '/voz_stage4_baseline')
    const where = { clave: 'general' }
    const anterior = await prisma.vozConfiguracion.findUniqueOrThrow({ where })
    await prisma.vozConfiguracion.update({ where, data: { valor: { ...CONFIG_INICIAL, formularioVinculadoHabilitado: true } } })
    try {
        const referencia = { spreadsheetId: 'sintetico', hoja: 'Pedidos_online', externalId: randomUUID(), estadoFuente: 'Entregado' }
        const crear = (reemitir = false) => crearInvitacionParaPedido(referencia, 'prueba', 7, prisma, { reemitir, confirmarEntrega: false, productos: ['Prueba'] })
        const resultados = await Promise.allSettled([crear(), crear()])
        const exitos = resultados.filter(r => r.status === 'fulfilled')
        assert.equal(exitos.length, 1)
        const primera = exitos[0].value
        const id = primera.invitacionId
        const guardada = await prisma.vozInvitacion.findUniqueOrThrow({ where: { id }, include: { pedidoExterno: true } })
        assert.equal(guardada.tokenHash, hashToken(primera.token))
        assert.equal(guardada.enviadaAt, null)
        assert.equal(guardada.pedidoExterno.externalId, referencia.externalId)
        await prisma.vozInvitacion.update({ where: { id }, data: { venceAt: new Date(0) } })
        assert.equal(estadoInvitacion({ ...guardada, venceAt: new Date(0) }), 'VENCIDA')
        await assert.rejects(crear(), /reemisión/)
        const segunda = await crear(true)
        assert.notEqual(segunda.token, primera.token)
        assert.ok((await prisma.vozInvitacion.findUniqueOrThrow({ where: { id } })).revocadaAt)
        const acceso = { tipo: 'invitacion', token: segunda.token }
        const contexto = await obtenerContextoPublico(acceso)
        const enviar = () => enviarOpinionPublica({ acceso, contextoFirmado: contexto.publico.contextoFirmado,
            claveEnvio: randomUUID().replaceAll('-', ''), calificacion: 5, modalidad: 'RETIRO',
            aspectos: {}, categorias: [], recompra: 'SI', contacto: { desea: false } })
        const envios = await Promise.allSettled([enviar(), enviar()])
        assert.equal(envios.filter(e => e.status === 'fulfilled').length, 1, JSON.stringify(envios))
        const opinion = await prisma.vozOpinion.findUniqueOrThrow({ where: { invitacionId: segunda.invitacionId } })
        assert.equal(opinion.pedidoExternoId, guardada.pedidoExternoId)
        await assert.rejects(crear(true), /opinión vinculada/)
        console.log('OK: concurrencia, hash, fotografía, vencimiento, reemisión y respuesta previa')
    } finally {
        await prisma.vozConfiguracion.update({ where, data: { valor: anterior.valor as object } })
    }
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
