import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { CONFIG_INICIAL } from '@/lib/voz-cliente/inicial'
import { ejecutarRecurrencias } from '@/lib/voz-cliente/recurrencias'
import { cambiarOportunidad, crearOportunidad, guardarAccion } from '@/lib/voz-cliente/oportunidades'

const url = new URL(process.env.DATABASE_URL || '')
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '55433' || url.pathname !== '/voz_stage4_baseline')
    throw new Error('Esta verificación sólo admite la base local aislada voz_stage4_baseline.')

const sufijo = randomUUID().slice(0, 8)
const ahora = new Date()
const fecha = (minutosAntes: number) => minutosAntes === 0 ? new Date() : new Date(ahora.getTime() - minutosAntes * 60000)
const formId = `test-voz4-${sufijo}`
const ubicacionId = `test-voz4-sede-${sufijo}`
const categoriaId = `test-voz4-categoria-${sufijo}`
const opinionIds: string[] = []

async function crearOpinion(minutosAntes: number, calificacion = 5) {
    const o = await prisma.vozOpinion.create({ data: { formularioId: formId, ubicacionId, tipo: 'LIBRE', calificacion,
        createdAt: fecha(minutosAntes), categorias: { create: { categoriaId } } } })
    opinionIds.push(o.id)
    return o
}

async function main() {
    await prisma.vozConfiguracion.upsert({ where: { clave: 'general' }, create: { clave: 'general', valor: CONFIG_INICIAL }, update: {} })
    await prisma.vozFormularioVersion.create({ data: { id: formId, numero: Math.floor(Math.random() * 100000000) + 1000000, publicadaAt: ahora } })
    await prisma.ubicacion.create({ data: { id: ubicacionId, nombre: `Local prueba Voz ${sufijo}`, tipo: 'LOCAL' } })
    await prisma.vozCategoria.create({ data: { id: categoriaId, formularioId: formId, codigo: `demora_${sufijo}`, nombre: 'Demora de prueba', orden: 1 } })
    await crearOpinion(40); await crearOpinion(30)
    await ejecutarRecurrencias('MANUAL', 'PRUEBA')
    assert.equal(await prisma.vozOportunidad.count({ where: { categoriaId } }), 0, 'Dos opiniones no llegan al umbral')
    await crearOpinion(20)
    const paralelas = await Promise.allSettled([ejecutarRecurrencias('MANUAL', 'PRUEBA'), ejecutarRecurrencias('MANUAL', 'PRUEBA')])
    assert.ok(paralelas.some(x => x.status === 'fulfilled'))
    const general = await prisma.vozOportunidad.findMany({ where: { categoriaId, dimension: 'GENERAL' }, include: { opiniones: true } })
    assert.equal(general.length, 1, 'La ejecución concurrente no duplica')
    assert.equal(general[0].opiniones.length, 3)
    await crearOpinion(0)
    await ejecutarRecurrencias('MANUAL', 'PRUEBA')
    const actualizada = await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: general[0].id }, include: { opiniones: true } })
    assert.equal(actualizada.opiniones.length, 4, 'Una opinión posterior se agrega a la oportunidad activa')
    assert.equal(actualizada.casosDetectados, 4)
    await prisma.vozOportunidad.updateMany({ where: { categoriaId }, data: { estado: 'CERRADA', cerradaAt: new Date(), claveActiva: null } })
    await crearOpinion(0); await crearOpinion(0); await crearOpinion(0)
    await ejecutarRecurrencias('MANUAL', 'PRUEBA')
    const reincidente = await prisma.vozOportunidad.findFirstOrThrow({ where: { categoriaId, dimension: 'GENERAL', estado: 'DETECTADA' } })
    assert.equal(reincidente.reincideDeId, general[0].id, 'La reincidencia apunta a la cerrada')
    assert.equal(reincidente.casosDetectados, 3, 'La reincidencia sólo cuenta opiniones posteriores al cierre')
    const manual = await crearOportunidad({ titulo: 'Prueba manual sin reseñas', prioridad: 'MEDIA' }, 'PRUEBA')
    assert.equal(manual.origen, 'MANUAL')
    const accion = await guardarAccion(manual.id, { version: manual.version, tipo: 'CORRECTIVA', descripcion: 'Revisar proceso', estado: 'PENDIENTE' }, 'PRUEBA')
    assert.equal(accion.estado, 'PENDIENTE')
    const luego = await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: manual.id } })
    await cambiarOportunidad(manual.id, { version: luego.version, estado: 'EN_ANALISIS' }, 'PRUEBA')
    let conflicto = false
    try { await cambiarOportunidad(manual.id, { version: luego.version, estado: 'ACCION_PLANIFICADA' }, 'PRUEBA') } catch { conflicto = true }
    assert.equal(conflicto, true, 'La versión anterior debe rechazarse')
    assert.ok(await prisma.vozEventoOportunidad.count({ where: { oportunidadId: manual.id } }) >= 3)
    console.log(JSON.stringify({ resultado: 'OK', opiniones: opinionIds.length, oportunidadesGenerales: 2, ejecuciones: paralelas.map(x => x.status), accion: accion.estado, conflictoOptimista: conflicto }))
}

main().finally(async () => { await prisma.$disconnect() }).catch(error => { console.error(error); process.exitCode = 1 })
