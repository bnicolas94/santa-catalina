import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { gestionInvitaciones } from '@/lib/voz-cliente/gestion-invitaciones'

async function main() {
    const u = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(u.host + u.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const id = randomUUID()
    const pedido = await prisma.vozPedidoExterno.create({ data: { spreadsheetId: 'stage54', hoja: 'Prueba', externalId: id } })
    const formulario = await prisma.vozFormularioVersion.findFirstOrThrow()
    const fecha = new Date('2025-01-10T12:00:00Z')
    for (const [n, horas] of [1, 3, 5].entries()) {
        const i = await prisma.vozInvitacion.create({ data: {
            pedidoExternoId: pedido.id, formularioId: formulario.id, tokenHash: randomUUID(),
            creadaPorId: 'stage54', createdAt: fecha, venceAt: new Date('2025-01-15Z'),
            enviadaAt: n === 1 ? null : fecha, respondidaAt: new Date(+fecha + horas * 3600000),
        } })
        if (n === 2) await prisma.vozAuditoria.create({ data: { entidad: 'INVITACION', entidadId: i.id, accion: 'REEMITIR', actorId: 'stage54' } })
    }
    const p = new URLSearchParams({ desde: '2025-01-10', hasta: '2025-01-10', referencia: id })
    const r = await gestionInvitaciones(p)
    assert.equal(r.total, 3)
    assert.equal(r.resumen.pedidos, 1)
    assert.equal(r.resumen.reemitidas, 1)
    assert.equal(r.resumen.respondidas, 3)
    assert.equal(r.resumen.respondidasConEnvio, 2)
    assert.equal(r.resumen.medianaGeneracion, 10800)
    assert.equal(r.resumen.promedioEnvio, 10800)
    p.set('pagina', '2')
    assert.equal((await gestionInvitaciones(p)).filas.length, 0)
    p.set('estado', 'GENERADA')
    assert.equal((await gestionInvitaciones(p)).resumen.tasaGeneradas, null)
    console.log('OK: filtros SQL, cohorte, reemisiones, tiempos, pedidos únicos y paginación')
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
