import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { CONFIG_INICIAL, inicializarVozCliente } from '@/lib/voz-cliente/inicial'
import { obtenerContextoPublico, enviarOpinionPublica } from '@/lib/voz-cliente/publico'
import { actualizarConfiguracionVoz } from '@/lib/voz-cliente/configuracion'
import { publicarFormulario, formularioVigente } from '@/lib/voz-cliente/formularios'
import { crearOportunidad, cambiarOportunidad, cambiarEvidencias, evaluarOportunidad, consolidarOportunidades } from '@/lib/voz-cliente/oportunidades'
import { ejecutarRecurrencias } from '@/lib/voz-cliente/recurrencias'

const u = new URL(process.env.DATABASE_URL ?? '')
assert.ok(['127.0.0.1', 'host.docker.internal'].includes(u.hostname))
assert.equal(u.port, '55433'); assert.equal(u.pathname, '/voz_stage6423_linux')
const actor = 'stage6424-' + randomUUID()
async function race(name: string, operations: Array<() => Promise<unknown>>, check: (results: PromiseSettledResult<unknown>[]) => Promise<void>) {
    // Los resultados válidos se definen en cada check antes de disparar las promesas.
    const results = await Promise.allSettled(operations.map(operation => operation()))
    await check(results)
    console.log(JSON.stringify({ escenario: name, estados: results.map(r => r.status === 'fulfilled' ? 'OK' : String(r.reason.code ?? r.reason.status ?? r.reason.message)) }))
}
const ok = (r: PromiseSettledResult<unknown>[]) => r.filter(x => x.status === 'fulfilled').length
async function main() {
    if (process.env.VOZ_CARRERA_SOLO_REVERSION === 'true') {
        const form = await formularioVigente(); assert.ok(form)
        const opinion = await prisma.vozOpinion.create({ data: { tipo: 'LIBRE', formularioId: form.id, calificacion: 5 } })
        const opportunity = await crearOportunidad({ titulo: actor, opinionIds: [opinion.id] }, actor)
        await cambiarEvidencias(opportunity.id, { version: opportunity.version, accion: 'DESVINCULAR', opinionIds: [opinion.id], justificacion: 'Excluir fixture' }, actor)
        const v = (await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: opportunity.id } })).version
        await race('reversion_exclusion_vinculacion', [
            () => cambiarEvidencias(opportunity.id, { version: v, accion: 'REVERTIR_EXCLUSION', opinionIds: [opinion.id], justificacion: 'Revisión' }, actor),
            () => cambiarEvidencias(opportunity.id, { version: v, accion: 'VINCULAR', opinionIds: [opinion.id], justificacion: 'Reincorporar' }, actor),
        ], async r => {
            assert.equal(ok(r), 1)
            assert.equal(await prisma.vozExclusionOportunidad.count({ where: { oportunidadId: opportunity.id, opinionId: opinion.id, revertidaAt: null } }), 0)
            assert.equal(await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: opportunity.id, opinionId: opinion.id } }), 0)
        })
        const final = await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: opportunity.id } })
        await cambiarEvidencias(opportunity.id, { version: final.version, accion: 'VINCULAR', opinionIds: [opinion.id], justificacion: 'Reincorporación tras resolver conflicto' }, actor)
        assert.equal(await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: opportunity.id, opinionId: opinion.id } }), 1)
        return
    }
    await inicializarVozCliente(prisma)
    const sede = await prisma.ubicacion.create({ data: { nombre: actor, tipo: 'LOCAL' } })
    const config = { ...CONFIG_INICIAL, formularioLibreHabilitado: true, formularioVinculadoHabilitado: true, sucursalesHabilitadas: [sede.id] }
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: config } })
    const enlace = await prisma.vozEnlaceGeneral.create({ data: { codigo: randomUUID(), creadoPorId: actor, ubicacionId: sede.id } })
    const acceso = { tipo: 'enlace', codigo: enlace.codigo }
    const contexto = await obtenerContextoPublico(acceso)
    const enviar = () => enviarOpinionPublica({ acceso, contextoFirmado: contexto.publico.contextoFirmado, claveEnvio: randomUUID().replaceAll('-', ''), calificacion: 5, modalidad: 'RETIRO', ubicacionId: sede.id, aspectos: {}, categorias: [], recompra: 'SI', contacto: { desea: false } })
    // Puede aceptarse antes del cambio o rechazarse después; nunca más de una recepción por carrera.
    for (const kind of ['enlace', 'sucursal', 'configuracion']) {
        await prisma.vozEnlaceGeneral.update({ where: { id: enlace.id }, data: { activo: true } })
        await prisma.ubicacion.update({ where: { id: sede.id }, data: { activo: true } })
        await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: config } })
        const before = await prisma.vozOpinion.count({ where: { enlaceGeneralId: enlace.id } })
        const mutation = async () => {
            if (kind === 'enlace') return prisma.vozEnlaceGeneral.update({ where: { id: enlace.id }, data: { activo: false } })
            if (kind === 'sucursal') return prisma.ubicacion.update({ where: { id: sede.id }, data: { activo: false } })
            const current = await prisma.vozConfiguracion.findUniqueOrThrow({ where: { clave: 'general' } })
            return actualizarConfiguracionVoz({ ...config, formularioLibreHabilitado: false }, current.version, actor)
        }
        await race(kind + '_recepcion', [mutation, enviar], async r => {
            const delta = await prisma.vozOpinion.count({ where: { enlaceGeneralId: enlace.id } }) - before
            assert.equal(delta, r[1].status === 'fulfilled' ? 1 : 0)
            assert.equal(r[0].status, 'fulfilled')
        })
        await assert.rejects(enviar())
    }
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: config } })
    const nueva = () => crearOportunidad({ titulo: actor }, actor)
    const op = await nueva()
    const evaluar = (id: string, version: number) => evaluarOportunidad(id, { version, anteriorDesde: '2026-11-01', anteriorHasta: '2026-11-01', posteriorDesde: '2026-11-03', posteriorHasta: '2026-11-03', intervencion: '2026-11-02', indicador: 'Prueba', conclusion: 'Sintético', resultado: 'EVIDENCIA_INSUFICIENTE' }, actor)
    await race('evaluaciones_concurrentes', [() => evaluar(op.id, op.version), () => evaluar(op.id, op.version)], async r => {
        assert.equal(ok(r), 1); assert.equal(await prisma.vozEvaluacionOportunidad.count({ where: { oportunidadId: op.id } }), 1)
    })
    const close = await nueva()
    await evaluar(close.id, close.version)
    const current = await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: close.id } })
    await prisma.vozOportunidad.update({ where: { id: close.id }, data: { estado: 'EN_SEGUIMIENTO' } })
    await race('edicion_cierre', [() => cambiarOportunidad(close.id, { version: current.version, titulo: actor + '-edit' }, actor), () => cambiarOportunidad(close.id, { version: current.version, estado: 'CERRADA', justificacion: 'Prueba de cierre' }, actor)], async r => {
        assert.equal(ok(r), 1)
        assert.equal((await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: close.id } })).version, current.version + 1)
    })
    const form = await formularioVigente(); assert.ok(form)
    const opinion = await prisma.vozOpinion.create({ data: { tipo: 'LIBRE', formularioId: form.id, calificacion: 5 } })
    const evidence = await crearOportunidad({ titulo: actor, opinionIds: [opinion.id] }, actor)
    await race('exclusion_reincorporacion', [() => cambiarEvidencias(evidence.id, { version: evidence.version, accion: 'DESVINCULAR', opinionIds: [opinion.id], justificacion: 'Prueba' }, actor), () => cambiarEvidencias(evidence.id, { version: evidence.version, accion: 'VINCULAR', opinionIds: [opinion.id], justificacion: 'Prueba' }, actor)], async r => {
        assert.equal(ok(r), 1)
        const links = await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: evidence.id, opinionId: opinion.id } })
        const exclusions = await prisma.vozExclusionOportunidad.count({ where: { oportunidadId: evidence.id, opinionId: opinion.id, revertidaAt: null } })
        assert.equal(links + exclusions, 1)
    })
    const a = await nueva(), b = await nueva()
    await race('consolidaciones_opuestas', [() => consolidarOportunidades(a.id, { secundariaId: b.id, principalVersion: a.version, secundariaVersion: b.version, justificacion: 'Prueba' }, actor), () => consolidarOportunidades(b.id, { secundariaId: a.id, principalVersion: b.version, secundariaVersion: a.version, justificacion: 'Prueba' }, actor)], async r => { assert.equal(ok(r), 1) })
    await race('detector_manual_programado', [() => ejecutarRecurrencias('MANUAL', actor), () => ejecutarRecurrencias('PROGRAMADO')], async r => { assert.ok(ok(r) >= 1) })
    const publication = { preguntas: form.preguntas.map(p => ({ codigo: p.codigo, texto: p.texto, tipo: p.tipo, orden: p.orden, obligatoria: p.obligatoria, activa: p.activa, opciones: p.opciones, condiciones: p.condiciones })), categorias: form.categorias.map(c => ({ codigo: c.codigo, nombre: c.nombre, orden: c.orden, activa: c.activa, padreCodigo: form.categorias.find(p => p.id === c.padreId)?.codigo ?? null })) }
    const before = await prisma.vozFormularioVersion.count()
    await race('publicaciones_simultaneas', [() => publicarFormulario(publication, actor), () => publicarFormulario(publication, actor)], async r => {
        assert.ok(ok(r) >= 1); assert.equal(await prisma.vozFormularioVersion.count() - before, ok(r))
        const rows = await prisma.vozFormularioVersion.findMany({ select: { numero: true } }); assert.equal(new Set(rows.map(x => x.numero)).size, rows.length)
    })
    console.log(JSON.stringify({ eventos: await prisma.vozEventoOportunidad.count({ where: { actorId: actor } }), auditorias: await prisma.vozAuditoria.count({ where: { actorId: actor } }) }))
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
