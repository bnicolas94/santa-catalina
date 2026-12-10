import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { obtenerConfiguracionVoz } from './configuracion'
import { identidadCategoria } from './oportunidades-reglas'
import { VozClienteError } from './reglas'

export type ConfigMotor = { recurrenciaCasos: number; recurrenciaDias: number; recurrenciaDimensiones: string[]; aspectosDisconformidad: string[]; reincidenciaDias: number; frecuenciaDeteccionMinutos: number }
export type OpinionMotor = Awaited<ReturnType<typeof cargarOpiniones>>[number]
export const cargarOpiniones = (desde: Date, db: Prisma.TransactionClient | typeof prisma = prisma, hasta?: Date) => db.vozOpinion.findMany({ where: { createdAt: { gte: desde, ...(hasta ? { lt: hasta } : {}) } },
    select: { id: true, createdAt: true, ubicacionId: true, modalidad: true, riesgoAlimentario: true, pedidoExterno: { select: { canal: true } },
        categorias: { select: { categoria: { select: { id: true, codigo: true, nombre: true, identidadSemantica: true, padre: { select: { codigo: true, nombre: true } } } } } },
        respuestas: { where: { pregunta: { tipo: 'ASPECTO' } }, select: { valor: true, pregunta: { select: { codigo: true, texto: true } } } },
        caso: { select: { errorConfirmado: true, inconveniente: true, productoAfectado: true } } } })

export function señalesOpinion(o: OpinionMotor, config: ConfigMotor) {
    const señales = new Map<string, { titulo: string; categoriaId: string | null; origen: string }>()
    for (const { categoria: c } of o.categorias) {
        if (c.codigo === 'ninguno') continue
        if (o.riesgoAlimentario && c.codigo === 'inocuidad') continue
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
    if (o.riesgoAlimentario) señales.set('R:INOCUIDAD', { titulo: 'Posible riesgo alimentario: revisión prioritaria', categoriaId: null, origen: 'RIESGO_ALIMENTARIO' })
    return señales
}

export function medirSenal(opiniones: OpinionMotor[], clave: string | null, aspectosDisconformidad: string[]) {
    const distintas = [...new Map(opiniones.map(o => [o.id, o])).values()]
    return { opiniones: distintas.length, incidencias: clave ? distintas.filter(o => señalesOpinion(o, { aspectosDisconformidad } as ConfigMotor).has(clave)).length : 0 }
}

export function agruparRecurrencias(opiniones: OpinionMotor[], config: ConfigMotor, exigirUmbral = true) {
    const grupos = new Map<string, { clave: string; senal: string; titulo: string; senalOrigen: string; dimension: string; categoriaId: string | null; ubicacionId: string | null; modalidad: string | null; canal: string | null; productoClave: string | null; opinionIds: Set<string>; ultima: Date; riesgo: boolean }>()
    for (const o of opiniones) for (const [senal, info] of señalesOpinion(o, config)) {
        const dims: Array<[string, string, string | null, string | null, string | null]> = [['GENERAL', 'TODAS', null, null, null],
            ['SUCURSAL', o.ubicacionId ?? 'SIN_IDENTIFICAR', o.ubicacionId, null, null]]
        if (o.modalidad) dims.push(['MODALIDAD', o.modalidad, null, o.modalidad, null])
        if (o.pedidoExterno?.canal) dims.push(['CANAL', o.pedidoExterno.canal, null, null, o.pedidoExterno.canal])
        if (o.caso?.productoAfectado) dims.push(['PRODUCTO', o.caso.productoAfectado.trim().toLowerCase(), null, null, null])
        for (const [dimension, valor, ubicacionId, modalidad, canal] of dims) {
            if (!config.recurrenciaDimensiones.includes(dimension)) continue
            const clave = createHash('sha256').update(JSON.stringify([senal, dimension, valor])).digest('hex')
            const g = grupos.get(clave) ?? { clave, senal, titulo: info.titulo, senalOrigen: info.origen, dimension, categoriaId: info.categoriaId, ubicacionId, modalidad, canal, productoClave: dimension === 'PRODUCTO' ? valor : null, opinionIds: new Set<string>(), ultima: o.createdAt, riesgo: false }
            g.opinionIds.add(o.id); if (o.createdAt > g.ultima) g.ultima = o.createdAt; g.riesgo ||= senal === 'R:INOCUIDAD'
            grupos.set(clave, g)
        }
    }
    return [...grupos.values()].filter(g => !exigirUmbral || g.opinionIds.size >= (g.senal === 'R:INOCUIDAD' ? 1 : config.recurrenciaCasos))
}

export function consolidarDetecciones(grupos: ReturnType<typeof agruparRecurrencias>) {
    const porSenal = new Map<string, typeof grupos>()
    for (const grupo of grupos) porSenal.set(grupo.senal, [...(porSenal.get(grupo.senal) ?? []), grupo])
    return [...porSenal.values()].map(relacionadas => ({
        principal: relacionadas.find(g => g.dimension === 'GENERAL') ?? relacionadas.sort((a, b) => b.opinionIds.size - a.opinionIds.size)[0],
        relacionadas,
    }))
}

export async function ejecutarRecurrencias(origen: 'MANUAL' | 'PROGRAMADO', actorId?: string) {
    const configuracion = (await obtenerConfiguracionVoz()).valor as ConfigMotor
    const inicio = new Date()
    await prisma.vozEjecucionRecurrencia.updateMany({ where: { estado: 'EN_CURSO', inicioAt: { lt: new Date(inicio.getTime() - 10 * 60000) } },
        data: { estado: 'INTERRUMPIDA', finAt: inicio, error: 'La ejecución no finalizó antes del reinicio o plazo esperado.' } })
    const ejecucion = await prisma.vozEjecucionRecurrencia.create({ data: { origen, actorId } })
    try {
        const resultado = await prisma.$transaction(async tx => {
            const lock = await tx.$queryRaw<Array<{ obtenido: boolean }>>`SELECT pg_try_advisory_xact_lock(91234761) AS obtenido`
            if (!lock[0]?.obtenido) throw new VozClienteError('El detector ya está en ejecución.', 409)
            const desde = new Date(inicio.getTime() - Math.max(configuracion.recurrenciaDias, configuracion.reincidenciaDias) * 86400000)
            const opiniones = await cargarOpiniones(desde, tx)
            const ventanaGeneral = new Date(inicio.getTime() - configuracion.recurrenciaDias * 86400000)
            const grupos = consolidarDetecciones(agruparRecurrencias(opiniones, configuracion, false))
            let creadas = 0, actualizadas = 0
            for (const conjunto of grupos) {
                const g = conjunto.principal
                const claves = conjunto.relacionadas.map(x => x.clave)
                const coincidente = await tx.vozOportunidad.findFirst({ where: { estado: { not: 'CERRADA' }, principalId: null, OR: [{ senalClave: g.senal, origen: 'AUTOMATICA' }, { claveActiva: { in: claves } },
                    { relacionadas: { some: { senalClave: g.senal } } }] },
                    orderBy: { createdAt: 'asc' }, select: { id: true, createdAt: true, casosDetectados: true, riesgoAlimentario: true, ultimaIncidenciaAt: true,
                        principalId: true,
                        exclusiones: { where: { revertidaAt: null }, select: { opinionId: true } } } })
                const activa = coincidente?.principalId ? await tx.vozOportunidad.findUnique({ where: { id: coincidente.principalId }, select: { id: true, createdAt: true, casosDetectados: true,
                    riesgoAlimentario: true, ultimaIncidenciaAt: true, principalId: true, exclusiones: { where: { revertidaAt: null }, select: { opinionId: true } } } }) : coincidente
                if (activa) {
                    const excluidas = new Set(activa.exclusiones.map(x => x.opinionId))
                    const nuevasOpiniones = opiniones.filter(o => o.createdAt > activa.createdAt && o.createdAt >= ventanaGeneral && g.opinionIds.has(o.id) && !excluidas.has(o.id))
                    const opinionIds = nuevasOpiniones.map(o => o.id)
                    const riesgoNuevo = nuevasOpiniones.some(o => o.riesgoAlimentario)
                    const nuevas = await tx.vozOportunidadOpinion.createMany({ data: opinionIds.map(opinionId => ({ oportunidadId: activa.id, opinionId })), skipDuplicates: true })
                    if (nuevas.count || (riesgoNuevo && !activa.riesgoAlimentario)) {
                        const total = await tx.vozOportunidadOpinion.count({ where: { oportunidadId: activa.id } })
                        await tx.vozOportunidad.update({ where: { id: activa.id }, data: { casosDetectados: total,
                            ultimaIncidenciaAt: nuevasOpiniones.reduce((max, o) => !max || o.createdAt > max ? o.createdAt : max, activa.ultimaIncidenciaAt),
                            riesgoAlimentario: activa.riesgoAlimentario || riesgoNuevo, prioridad: g.riesgo ? 'CRITICA' : undefined, version: { increment: 1 } } })
                        await tx.vozEventoOportunidad.create({ data: { oportunidadId: activa.id, accion: 'NUEVA_EVIDENCIA', actorId: actorId ?? 'MOTOR', despues: { opinionIds, total, dimensiones: conjunto.relacionadas.map(x => x.dimension) } } })
                        actualizadas++
                    }
                    continue
                }
                const anterior = await tx.vozOportunidad.findFirst({ where: { estado: 'CERRADA', principalId: null, OR: [{ senalClave: g.senal, origen: 'AUTOMATICA' }, { claveProblema: { in: claves } },
                    { relacionadas: { some: { senalClave: g.senal } } }] }, orderBy: { cerradaAt: 'desc' }, select: { id: true, cerradaAt: true } })
                const umbral = g.riesgo ? 1 : configuracion.recurrenciaCasos
                if (anterior?.cerradaAt) {
                    const posteriores = opiniones.filter(o => o.createdAt > anterior.cerradaAt! && o.createdAt.getTime() >= inicio.getTime() - configuracion.reincidenciaDias * 86400000 && g.opinionIds.has(o.id))
                    if (posteriores.length < umbral) continue
                }
                if (!anterior && opiniones.filter(o => o.createdAt >= ventanaGeneral && g.opinionIds.has(o.id)).length < umbral) continue
                const evidencias = anterior?.cerradaAt ? opiniones.filter(o => o.createdAt > anterior.cerradaAt! && g.opinionIds.has(o.id)).map(o => o.id) : opiniones.filter(o => o.createdAt >= ventanaGeneral && g.opinionIds.has(o.id)).map(o => o.id)
                const o = await tx.vozOportunidad.create({ data: { titulo: g.titulo, origen: 'AUTOMATICA', dimension: g.dimension, categoriaId: g.categoriaId,
                    ubicacionId: g.ubicacionId, modalidad: g.modalidad, canal: g.canal, productoClave: g.productoClave, claveProblema: g.clave, claveActiva: g.clave,
                    senalClave: g.senal, criterioMedicion: { tipo: 'SENAL', clave: g.senal, aspectosDisconformidad: configuracion.aspectosDisconformidad },
                    casosDetectados: evidencias.length, primeraDeteccionAt: inicio, ultimaIncidenciaAt: g.ultima,
                    riesgoAlimentario: opiniones.some(x => evidencias.includes(x.id) && x.riesgoAlimentario),
                    prioridad: g.riesgo ? 'CRITICA' : 'MEDIA', creadaPorId: actorId ?? 'MOTOR', reincideDeId: anterior?.id,
                    opiniones: { create: evidencias.map(opinionId => ({ opinionId })) } } })
                await tx.vozEventoOportunidad.create({ data: { oportunidadId: o.id, accion: anterior ? 'REINCIDENCIA' : 'DETECCION_AUTOMATICA', actorId: actorId ?? 'MOTOR',
                    despues: { opinionIds: evidencias, dimension: g.dimension, dimensionesRelacionadas: conjunto.relacionadas.map(x => ({ dimension: x.dimension, valor: x.ubicacionId ?? x.modalidad ?? x.canal })), senalOrigen: g.senalOrigen, ventanaDias: configuracion.recurrenciaDias, umbral, reincideDeId: anterior?.id ?? null } } })
                creadas++
            }
            await tx.vozEjecucionRecurrencia.update({ where: { id: ejecucion.id }, data: { estado: 'COMPLETADA', finAt: new Date(), opinionesAnalizadas: opiniones.length, creadas, actualizadas } })
            return { opinionesAnalizadas: opiniones.length, creadas, actualizadas, ejecucionId: ejecucion.id }
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120_000, maxWait: 10_000 })
        return resultado
    } catch (error) {
        await prisma.vozEjecucionRecurrencia.update({ where: { id: ejecucion.id }, data: { estado: 'ERROR', finAt: new Date(), error: error instanceof VozClienteError ? error.message : 'Error interno del detector.' } })
        throw error
    }
}

let worker: ReturnType<typeof setInterval> | undefined
export function iniciarDetectorVoz() {
    if (worker || process.env.VOZ_RECURRENCIAS_AUTO === 'false') return
    const comprobar = async () => {
        try {
            const config = (await obtenerConfiguracionVoz()).valor as ConfigMotor
            const ultima = await prisma.vozEjecucionRecurrencia.findFirst({ where: { estado: { in: ['COMPLETADA', 'ERROR', 'INTERRUMPIDA'] } }, orderBy: { inicioAt: 'desc' }, select: { inicioAt: true } })
            if (!ultima || Date.now() - ultima.inicioAt.getTime() >= config.frecuenciaDeteccionMinutos * 60000) await ejecutarRecurrencias('PROGRAMADO')
        } catch { console.error('[Voz del cliente] Detector: ejecución no completada') }
    }
    worker = setInterval(comprobar, 5 * 60000)
    worker.unref?.()
    void comprobar()
}
