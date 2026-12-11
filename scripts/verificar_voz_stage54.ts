import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { gestionInvitaciones } from '@/lib/voz-cliente/gestion-invitaciones'

async function main() {
    const u = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(u.host + u.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const id = randomUUID()
    const pedido = await prisma.vozPedidoExterno.create({ data: { spreadsheetId: 'stage54', hoja: id, externalId: id } })
    const formulario = await prisma.vozFormularioVersion.findFirstOrThrow()
    const sedes = await Promise.all(['Norte', 'Sur', 'Sin actividad'].map(nombre => prisma.ubicacion.create({
        data: { nombre: nombre + ' ' + id, tipo: 'LOCAL' },
    })))
    const enlace = await prisma.vozEnlaceGeneral.create({ data: { codigo: id, creadoPorId: 'stage54' } })
    const config = await prisma.vozConfiguracion.findUniqueOrThrow({ where: { clave: 'general' } })
    const fecha = new Date('2025-01-10T12:00:00Z')
    for (const [n, horas] of [1, 3, 5].entries()) {
        const i = await prisma.vozInvitacion.create({ data: {
            pedidoExternoId: pedido.id, formularioId: formulario.id, tokenHash: randomUUID(),
            creadaPorId: 'stage54', createdAt: fecha, venceAt: new Date('2025-01-15Z'),
            enviadaAt: n === 1 ? null : fecha, respondidaAt: new Date(+fecha + horas * 3600000),
        } })
        if (n === 2) await prisma.vozAuditoria.create({ data: { entidad: 'INVITACION', entidadId: i.id, accion: 'REEMITIR', actorId: 'stage54',
            detalle: { anteriorId: id, confirmacionManual: true } } })
    }
    const p = new URLSearchParams({ desde: '2025-01-10', hasta: '2025-01-10', referencia: id, fuente: id })
    await prisma.vozOpinion.createMany({ data: Array.from({ length: 102 }, (_, i) => ({
        tipo: 'LIBRE', formularioId: formulario.id, enlaceGeneralId: enlace.id, ubicacionId: sedes[i % 2].id,
        createdAt: new Date(+fecha + i * 86400000), calificacion: 5,
    })) })
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: {
        valor: { ...(config.valor as object), sucursalesHabilitadas: sedes.map(s => s.id) },
    } })
    try {
        const periodo = new URLSearchParams({ desde: '2025-01-10', hasta: '2025-05-01', fuente: id })
        const panel = await gestionInvitaciones(periodo)
        const csv = await gestionInvitaciones(periodo, true)
        assert.equal(panel.agrupadas.length, 100)
        assert.ok(panel.totalAgrupadas >= 102)
        assert.equal(panel.totalAgrupadas, csv.agrupadas.length)
        assert.equal(panel.totalOpiniones, csv.agrupadas.reduce((total, f) => total + Number(f.opiniones), 0))
        assert.equal(csv.enlaces.filter(e => e.id === enlace.id && !e.sucursalPredeterminada).length, 2)
        assert.equal(panel.comparacion.find(s => s.sucursal === sedes[0].nombre)?.opinionesEnlace, 51)
        assert.equal(panel.comparacion.find(s => s.sucursal === sedes[2].nombre)?.opinionesEnlace, 0)
    } finally {
        await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: config.valor as object } })
    }
    const r = await gestionInvitaciones(p)
    const evento = await prisma.vozAuditoria.findFirstOrThrow({ where: { entidadId: String(r.filas.find(f => f.reemitida)?.id) } })
    assert.deepEqual(evento.detalle, { anteriorId: id, confirmacionManual: true })
    assert.equal(evento.actorId, 'stage54')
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
    const filtrado = await gestionInvitaciones(p)
    assert.equal(filtrado.total, 0)
    assert.deepEqual(filtrado.resumen, r.resumen)
    assert.equal(r.comparacion.find(x => x.sucursal === 'Sin sucursal identificada')?.opinionesEnlace, 0)
    p.set('fuente', 'sin datos')
    assert.equal((await gestionInvitaciones(p)).resumen.tasaGeneradas, null)
    console.log('OK: filtros SQL, cohorte, reemisiones, tiempos, pedidos únicos y paginación')
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
