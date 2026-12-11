import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { crearInvitacionParaPedido, gestionarInvitacion } from '@/lib/voz-cliente/invitaciones'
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
        const referencia = { spreadsheetId: 'sintetico', hoja: 'Pedidos_online', externalId: randomUUID(), estadoFuente: 'Entregado', huellaFuente: 'a'.repeat(64) }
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
        await assert.rejects(crearInvitacionParaPedido({ ...referencia, fechaCompra: '2026-12-10', huellaFuente: 'b'.repeat(64) },
            'prueba', 7, prisma, { reemitir: true, confirmarEntrega: false, productos: ['Otro'] }), /FOTOGRAFIA_NO_COINCIDE/)
        assert.deepEqual(await prisma.vozPedidoExterno.findUniqueOrThrow({ where: { id: guardada.pedidoExternoId } }), guardada.pedidoExterno)
        const segunda = await crear(true)
        assert.notEqual(segunda.token, primera.token)
        assert.ok((await prisma.vozInvitacion.findUniqueOrThrow({ where: { id } })).revocadaAt)
        const sinEstado = { ...referencia, externalId: randomUUID(), estadoFuente: null }
        const manual = (confirmarEntrega: boolean) => crearInvitacionParaPedido(sinEstado, 'prueba', 7, prisma,
            { reemitir: false, confirmarEntrega, productos: [] })
        await assert.rejects(manual(false), /no figura como entregado/)
        const confirmada = await manual(true)
        const evento = await prisma.vozAuditoria.findFirstOrThrow({ where: { entidadId: confirmada.invitacionId } })
        assert.equal((evento.detalle as { confirmacionManual: boolean }).confirmacionManual, true)
        const accesoRevocado = { tipo: 'invitacion', token: confirmada.token }
        const contextoRevocado = await obtenerContextoPublico(accesoRevocado)
        await gestionarInvitacion(confirmada.invitacionId, 'prueba', true, 'Revocación de prueba')
        await assert.rejects(enviarOpinionPublica({ acceso: accesoRevocado, contextoFirmado: contextoRevocado.publico.contextoFirmado,
            claveEnvio: randomUUID().replaceAll('-', ''), calificacion: 5 }), { status: 410, message: /revocada/ })
        assert.equal(await prisma.vozOpinion.count({ where: { invitacionId: confirmada.invitacionId } }), 0)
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
        const carrera = await crearInvitacionParaPedido({ ...sinEstado, externalId: randomUUID() }, 'prueba', 7, prisma,
            { reemitir: false, confirmarEntrega: true, productos: [] })
        const accesoCarrera = { tipo: 'invitacion', token: carrera.token }
        const contextoCarrera = await obtenerContextoPublico(accesoCarrera)
        const carreraResultados = await Promise.allSettled([
            gestionarInvitacion(carrera.invitacionId, 'prueba', true, 'Revocación concurrente de prueba'),
            enviarOpinionPublica({ acceso: accesoCarrera, contextoFirmado: contextoCarrera.publico.contextoFirmado,
                claveEnvio: randomUUID().replaceAll('-', ''), calificacion: 5, modalidad: 'DELIVERY',
                aspectos: {}, categorias: [], recompra: 'SI', contacto: { desea: false } }),
        ])
        const final = await prisma.vozInvitacion.findUniqueOrThrow({
            where: { id: carrera.invitacionId }, include: { opinion: true },
        })
        assert.ok(!!final.revocadaAt !== !!final.respondidaAt)
        assert.equal(!!final.respondidaAt, !!final.opinion)
        assert.equal(carreraResultados.filter(r => r.status === 'fulfilled').length, 1)
        console.log(JSON.stringify({ carrera: 'revocacion_respuesta', revocada: !!final.revocadaAt, opinion: !!final.opinion }))
        console.log('OK: concurrencia, hash, fotografía intacta, pedido modificado, vencimiento, reemisión, entrega manual, revocación y consumo único')
    } finally {
        await prisma.vozConfiguracion.update({ where, data: { valor: anterior.valor as object } })
    }
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
