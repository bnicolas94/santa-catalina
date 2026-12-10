import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { obtenerConfiguracionVoz } from './configuracion'
import { identidadCategoria } from './oportunidades-reglas'
import { VozClienteError } from './reglas'

type ConfigMotor = { recurrenciaCasos: number; recurrenciaDias: number; recurrenciaDimensiones: string[]; aspectosDisconformidad: string[]; reincidenciaDias: number; frecuenciaDeteccionMinutos: number }
type OpinionMotor = Awaited<ReturnType<typeof cargarOpiniones>>[number]
const cargarOpiniones = (desde: Date) => prisma.vozOpinion.findMany({ where: { createdAt: { gte: desde } },
    select: { id: true, createdAt: true, ubicacionId: true, modalidad: true, riesgoAlimentario: true, pedidoExterno: { select: { canal: true } },
        categorias: { select: { categoria: { select: { id: true, codigo: true, nombre: true, identidadSemantica: true, padre: { select: { codigo: true, nombre: true } } } } } },
        respuestas: { where: { pregunta: { tipo: 'ASPECTO' } }, select: { valor: true, pregunta: { select: { codigo: true, texto: true } } } },
        caso: { select: { errorConfirmado: true, inconveniente: true, productoAfectado: true } } } })

export function señalesOpinion(o: OpinionMotor, config: ConfigMotor) {
    const señales = new Map<string, { titulo: string; categoriaId: string | null; origen: string }>()
    for (const { categoria: c } of o.categorias) {
        if (c.codigo === 'ninguno') continue
        const key = `C:${identidadCategoria(c)}`
        señales.set(key, { titulo: c.nombre, categoriaId: c.id, origen: 'CATEGORIA' })
    }
    for (const r of o.respuestas) if (config.aspectosDisconformidad.includes(r.pregunta.codigo) && (r.valor === 1 || r.valor === 2)) {
        señales.set(`A:${r.pregunta.codigo}:${r.pregunta.texto.normalize('NFD').toLowerCase()}`, { titulo: `Aspecto: ${r.pregunta.texto}`, categoriaId: null, origen: 'ASPECTO' })
    }
    if (o.caso?.inconveniente?.trim()) {
        const nombre = o.caso.inconveniente.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ')
        señales.set(`H:${nombre}`, { titulo: `${o.caso.errorConfirmado ? 'Problema confirmado' : 'Clasificación administrativa'}: ${o.caso.inconveniente.trim().slice(0, 160)}`, categoriaId: null, origen: o.caso.errorConfirmado ? 'CASO_CONFIRMADO' : 'CASO_CLASIFICADO' })
    }
    return señales
}

export function agruparRecurrencias(opiniones: OpinionMotor[], config: ConfigMotor, exigirUmbral = true) {
    const grupos = new Map<string, { clave: string; titulo: string; senalOrigen: string; dimension: string; categoriaId: string | null; ubicacionId: string | null; modalidad: string | null; canal: string | null; productoClave: string | null; opinionIds: Set<string>; ultima: Date; riesgo: boolean }>()
    for (const o of opiniones) for (const [senal, info] of señalesOpinion(o, config)) {
        const dims: Array<[string, string, string | null, string | null, string | null]> = [['GENERAL', 'TODAS', null, null, null],
            ['SUCURSAL', o.ubicacionId ?? 'SIN_IDENTIFICAR', o.ubicacionId, null, null]]
        if (o.modalidad) dims.push(['MODALIDAD', o.modalidad, null, o.modalidad, null])
        if (o.pedidoExterno?.canal) dims.push(['CANAL', o.pedidoExterno.canal, null, null, o.pedidoExterno.canal])
        if (o.caso?.productoAfectado) dims.push(['PRODUCTO', o.caso.productoAfectado.trim().toLowerCase(), null, null, null])
        for (const [dimension, valor, ubicacionId, modalidad, canal] of dims) {
            if (!config.recurrenciaDimensiones.includes(dimension)) continue
            const clave = createHash('sha256').update(JSON.stringify([senal, dimension, valor])).digest('hex')
            const g = grupos.get(clave) ?? { clave, titulo: info.titulo, senalOrigen: info.origen, dimension, categoriaId: info.categoriaId, ubicacionId, modalidad, canal, productoClave: dimension === 'PRODUCTO' ? valor : null, opinionIds: new Set<string>(), ultima: o.createdAt, riesgo: false }
            g.opinionIds.add(o.id); if (o.createdAt > g.ultima) g.ultima = o.createdAt; g.riesgo ||= o.riesgoAlimentario
            grupos.set(clave, g)
        }
    }
    return [...grupos.values()].filter(g => !exigirUmbral || g.opinionIds.size >= config.recurrenciaCasos)
}

export async function ejecutarRecurrencias(origen: 'MANUAL' | 'PROGRAMADO', actorId?: string) {
    const configuracion = (await obtenerConfiguracionVoz()).valor as ConfigMotor
    const inicio = new Date()
    const ejecucion = await prisma.vozEjecucionRecurrencia.create({ data: { origen, actorId } })
    try {
        const resultado = await prisma.$transaction(async tx => {
            const lock = await tx.$queryRaw<Array<{ obtenido: boolean }>>`SELECT pg_try_advisory_xact_lock(91234761) AS obtenido`
            if (!lock[0]?.obtenido) throw new VozClienteError('El detector ya está en ejecución.', 409)
            const desde = new Date(inicio.getTime() - configuracion.recurrenciaDias * 86400000)
            const opiniones = await cargarOpiniones(desde)
            const grupos = agruparRecurrencias(opiniones, configuracion, false)
            let creadas = 0, actualizadas = 0
            for (const g of grupos) {
                const activa = await tx.vozOportunidad.findUnique({ where: { claveActiva: g.clave }, select: { id: true, casosDetectados: true } })
                if (activa) {
                    const nuevas = await tx.vozOportunidadOpinion.createMany({ data: [...g.opinionIds].map(opinionId => ({ oportunidadId: activa.id, opinionId })), skipDuplicates: true })
                    if (nuevas.count) {
                        const total = await tx.vozOportunidadOpinion.count({ where: { oportunidadId: activa.id } })
                        await tx.vozOportunidad.update({ where: { id: activa.id }, data: { casosDetectados: total, ultimaIncidenciaAt: g.ultima, version: { increment: 1 } } })
                        await tx.vozEventoOportunidad.create({ data: { oportunidadId: activa.id, accion: 'NUEVA_EVIDENCIA', actorId: actorId ?? 'MOTOR', despues: { opinionIds: [...g.opinionIds], total } } })
                        actualizadas++
                    }
                    continue
                }
                if (g.opinionIds.size < configuracion.recurrenciaCasos) continue
                const anterior = await tx.vozOportunidad.findFirst({ where: { claveProblema: g.clave, estado: 'CERRADA' }, orderBy: { cerradaAt: 'desc' }, select: { id: true, cerradaAt: true } })
                if (anterior?.cerradaAt) {
                    const posteriores = opiniones.filter(o => o.createdAt > anterior.cerradaAt! && o.createdAt.getTime() >= inicio.getTime() - configuracion.reincidenciaDias * 86400000 && g.opinionIds.has(o.id))
                    if (posteriores.length < configuracion.recurrenciaCasos) continue
                }
                const evidencias = anterior?.cerradaAt ? opiniones.filter(o => o.createdAt > anterior.cerradaAt! && g.opinionIds.has(o.id)).map(o => o.id) : [...g.opinionIds]
                const o = await tx.vozOportunidad.create({ data: { titulo: g.titulo, origen: 'AUTOMATICA', dimension: g.dimension, categoriaId: g.categoriaId,
                    ubicacionId: g.ubicacionId, modalidad: g.modalidad, canal: g.canal, productoClave: g.productoClave, claveProblema: g.clave, claveActiva: g.clave,
                    casosDetectados: evidencias.length, primeraDeteccionAt: inicio, ultimaIncidenciaAt: g.ultima, riesgoAlimentario: g.riesgo,
                    prioridad: g.riesgo ? 'CRITICA' : 'MEDIA', creadaPorId: actorId ?? 'MOTOR', reincideDeId: anterior?.id,
                    opiniones: { create: evidencias.map(opinionId => ({ opinionId })) } } })
                await tx.vozEventoOportunidad.create({ data: { oportunidadId: o.id, accion: anterior ? 'REINCIDENCIA' : 'DETECCION_AUTOMATICA', actorId: actorId ?? 'MOTOR',
                    despues: { opinionIds: evidencias, dimension: g.dimension, senalOrigen: g.senalOrigen, ventanaDias: configuracion.recurrenciaDias, umbral: configuracion.recurrenciaCasos, reincideDeId: anterior?.id ?? null } } })
                creadas++
            }
            await tx.vozEjecucionRecurrencia.update({ where: { id: ejecucion.id }, data: { estado: 'COMPLETADA', finAt: new Date(), opinionesAnalizadas: opiniones.length, creadas, actualizadas } })
            return { opinionesAnalizadas: opiniones.length, creadas, actualizadas, ejecucionId: ejecucion.id }
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120_000, maxWait: 10_000 })
        return resultado
    } catch (error) {
        await prisma.vozEjecucionRecurrencia.update({ where: { id: ejecucion.id }, data: { estado: 'ERROR', finAt: new Date(), error: error instanceof Error ? error.message.slice(0, 1000) : 'Error desconocido' } })
        throw error
    }
}

let worker: ReturnType<typeof setInterval> | undefined
export function iniciarDetectorVoz() {
    if (worker || process.env.VOZ_RECURRENCIAS_AUTO === 'false') return
    worker = setInterval(async () => {
        try {
            const config = (await obtenerConfiguracionVoz()).valor as ConfigMotor
            const ultima = await prisma.vozEjecucionRecurrencia.findFirst({ where: { estado: 'COMPLETADA' }, orderBy: { inicioAt: 'desc' }, select: { inicioAt: true } })
            if (!ultima || Date.now() - ultima.inicioAt.getTime() >= config.frecuenciaDeteccionMinutos * 60000) await ejecutarRecurrencias('PROGRAMADO')
        } catch (error) { console.error('[Voz del cliente] Detector:', error instanceof Error ? error.message : 'Error desconocido') }
    }, 5 * 60000)
    worker.unref?.()
}
