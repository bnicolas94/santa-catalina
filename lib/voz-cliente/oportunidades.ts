import { Prisma, type VozEstadoOportunidad } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { objeto, texto, fechaArgentina, VozClienteError, PRIORIDADES, ESTADOS_OPORTUNIDAD } from './reglas'
import { listaIds, opcional, tasasEfectividad, TRANSICIONES_OPORTUNIDAD, validarAccion, version } from './oportunidades-reglas'
import { obtenerConfiguracionVoz } from './configuracion'
import { diaArgentinaSheet, rangoDiaArgentinaSheet } from '@/lib/google-sheets-caja'

const json = (v: unknown) => v as Prisma.InputJsonValue
const evento = (tx: Prisma.TransactionClient, oportunidadId: string, accion: string, actorId: string, antes: unknown, despues: unknown, justificacion?: string | null) =>
    tx.vozEventoOportunidad.create({ data: { oportunidadId, accion, actorId, antes: antes == null ? Prisma.JsonNull : json(antes), despues: despues == null ? Prisma.JsonNull : json(despues), justificacion } })

export async function crearOportunidad(input: unknown, actorId: string) {
    const d = objeto(input), opinionIds = listaIds(d.opinionIds, 'Opiniones')
    if (Object.keys(d).some(k => !['titulo', 'descripcion', 'categoriaId', 'ubicacionId', 'modalidad', 'prioridad', 'areaResponsable', 'responsableId', 'fechaLimite', 'opinionIds', 'casoId', 'riesgoAlimentario'].includes(k))) throw new VozClienteError('Campos no permitidos.')
    const prioridad = texto(d.prioridad ?? 'MEDIA', 'Prioridad', 20)
    if (!PRIORIDADES.includes(prioridad as typeof PRIORIDADES[number])) throw new VozClienteError('Prioridad inválida.')
    if (d.riesgoAlimentario !== undefined && typeof d.riesgoAlimentario !== 'boolean') throw new VozClienteError('Riesgo inválido.')
    return prisma.$transaction(async tx => {
        if (d.casoId) {
            const caso = await tx.vozCaso.findUnique({ where: { id: texto(d.casoId, 'Caso', 100) }, select: { opinionId: true } })
            if (!caso) throw new VozClienteError('Caso inexistente.', 404)
            if (!opinionIds.includes(caso.opinionId)) opinionIds.push(caso.opinionId)
        }
        const opiniones = await tx.vozOpinion.findMany({ where: { id: { in: opinionIds } }, select: { id: true, riesgoAlimentario: true } })
        if (opiniones.length !== opinionIds.length) throw new VozClienteError('Opinión inexistente.', 404)
        const responsableId = opcional(d.responsableId, 'Responsable', 100)
        if (responsableId && !(await tx.empleado.findUnique({ where: { id: responsableId }, select: { activo: true } }))?.activo) throw new VozClienteError('Responsable no disponible.')
        const oportunidad = await tx.vozOportunidad.create({ data: {
            titulo: texto(d.titulo, 'Título', 200), descripcion: opcional(d.descripcion, 'Descripción'), origen: 'MANUAL', creadaPorId: actorId,
            categoriaId: opcional(d.categoriaId, 'Categoría', 100), ubicacionId: opcional(d.ubicacionId, 'Sucursal', 100),
            modalidad: opcional(d.modalidad, 'Modalidad', 80), prioridad: prioridad as typeof PRIORIDADES[number],
            areaResponsable: opcional(d.areaResponsable, 'Área', 150), responsableId,
            fechaLimite: d.fechaLimite ? fechaArgentina(d.fechaLimite, 'Límite') : null,
            riesgoAlimentario: d.riesgoAlimentario === true || opiniones.some(o => o.riesgoAlimentario),
            casosDetectados: opinionIds.length, primeraDeteccionAt: new Date(), ultimaIncidenciaAt: opinionIds.length ? new Date() : null,
            opiniones: { create: opinionIds.map(opinionId => ({ opinionId })) },
        } })
        await evento(tx, oportunidad.id, 'CREACION_MANUAL', actorId, null, { opinionIds, titulo: oportunidad.titulo, prioridad })
        return oportunidad
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function cambiarOportunidad(id: string, input: unknown, actorId: string) {
    const d = objeto(input), v = version(d.version)
    const campos = ['titulo', 'descripcion', 'categoriaId', 'ubicacionId', 'modalidad', 'prioridad', 'areaResponsable', 'responsableId', 'fechaLimite', 'fechaSeguimiento', 'problema', 'causaPreliminar', 'investigacion', 'factores', 'causaRaiz', 'evidenciaCausa', 'loteConfirmadoId', 'estado', 'justificacion']
    if (Object.keys(d).some(k => k !== 'version' && !campos.includes(k))) throw new VozClienteError('Campos no permitidos.')
    return prisma.$transaction(async tx => {
        const actual = await tx.vozOportunidad.findUnique({ where: { id }, include: { acciones: true, evaluaciones: { orderBy: { createdAt: 'desc' }, take: 1 } } })
        if (!actual) throw new VozClienteError('Oportunidad inexistente.', 404)
        if (actual.version !== v) throw new VozClienteError('La oportunidad cambió. Recargá antes de editar.', 409)
        const data: Prisma.VozOportunidadUncheckedUpdateManyInput = { version: { increment: 1 } }
        for (const k of campos.filter(k => !['estado', 'justificacion', 'prioridad', 'fechaLimite', 'fechaSeguimiento'].includes(k))) {
            if (k in d) Object.assign(data, { [k]: k === 'titulo' ? texto(d[k], 'Título', 200) : opcional(d[k], k, ['categoriaId', 'ubicacionId', 'responsableId', 'loteConfirmadoId'].includes(k) ? 100 : k === 'modalidad' ? 80 : k === 'areaResponsable' ? 150 : 4000) })
        }
        if ('fechaLimite' in d) data.fechaLimite = d.fechaLimite ? fechaArgentina(d.fechaLimite, 'Límite') : null
        if ('fechaSeguimiento' in d) data.fechaSeguimiento = d.fechaSeguimiento ? fechaArgentina(d.fechaSeguimiento, 'Seguimiento') : null
        const justificacion = opcional(d.justificacion, 'Justificación', 1000)
        if (data.loteConfirmadoId) {
            if (!justificacion || !(data.evidenciaCausa || actual.evidenciaCausa)) throw new VozClienteError('Vincular un lote requiere trazabilidad documentada y justificación.')
            if (!(await tx.lote.findUnique({ where: { id: data.loteConfirmadoId as string }, select: { id: true } }))) throw new VozClienteError('Lote inexistente.', 404)
        }
        if ('prioridad' in d) {
            if (!PRIORIDADES.includes(d.prioridad as typeof PRIORIDADES[number])) throw new VozClienteError('Prioridad inválida.')
            if (d.prioridad !== actual.prioridad) { if (!justificacion) throw new VozClienteError('Cambiar prioridad requiere justificación.'); data.prioridad = d.prioridad as typeof PRIORIDADES[number] }
        }
        if ('estado' in d && d.estado !== actual.estado) {
            if (!ESTADOS_OPORTUNIDAD.includes(d.estado as typeof ESTADOS_OPORTUNIDAD[number]) || !TRANSICIONES_OPORTUNIDAD[actual.estado].includes(d.estado as VozEstadoOportunidad)) throw new VozClienteError('Transición no permitida.', 409)
            const nuevo = d.estado as VozEstadoOportunidad
            if (nuevo === 'ACCION_PLANIFICADA' && !actual.acciones.length) throw new VozClienteError('Registrá un plan de acción.')
            if (nuevo === 'EN_EJECUCION' && !actual.acciones.some(a => a.estado === 'EN_EJECUCION' || a.estado === 'EJECUTADA')) throw new VozClienteError('Iniciá una acción.')
            if (nuevo === 'EN_SEGUIMIENTO' && actual.acciones.some(a => a.tipo === 'CORRECTIVA' && a.estado !== 'EJECUTADA')) throw new VozClienteError('Ejecutá las acciones correctivas.')
            if (nuevo === 'CERRADA') {
                const ev = actual.evaluaciones[0]
                if (!ev?.conclusion) throw new VozClienteError('Documentá la evaluación y conclusión.')
                if (ev.resultado === 'EVIDENCIA_INSUFICIENTE' && !justificacion) throw new VozClienteError('El cierre excepcional requiere justificación.')
                data.cerradaAt = new Date(); data.claveActiva = null
            }
            if (actual.estado === 'CERRADA') { if (!justificacion) throw new VozClienteError('Reabrir requiere justificación.'); data.cerradaAt = null; if (actual.claveProblema) data.claveActiva = actual.claveProblema }
            data.estado = nuevo
        }
        if (Object.keys(data).length === 1) throw new VozClienteError('Sin cambios.')
        if (data.responsableId && !(await tx.empleado.findUnique({ where: { id: data.responsableId as string }, select: { activo: true } }))?.activo) throw new VozClienteError('Responsable no disponible.')
        const changed = await tx.vozOportunidad.updateMany({ where: { id, version: v }, data })
        if (!changed.count) throw new VozClienteError('Edición concurrente.', 409)
        await evento(tx, id, 'ACTUALIZAR', actorId, Object.fromEntries(Object.keys(data).filter(k => k !== 'version').map(k => [k, actual[k as keyof typeof actual] ?? null])), data, justificacion)
        return tx.vozOportunidad.findUniqueOrThrow({ where: { id } })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function guardarAccion(oportunidadId: string, input: unknown, actorId: string) {
    const d = objeto(input), v = version(d.version), accion = validarAccion(d)
    return prisma.$transaction(async tx => {
        const updated = await tx.vozOportunidad.updateMany({ where: { id: oportunidadId, version: v }, data: { version: { increment: 1 } } })
        if (!updated.count) throw new VozClienteError('La oportunidad cambió.', 409)
        const anterior = d.id ? await tx.vozAccionOportunidad.findFirst({ where: { id: texto(d.id, 'Acción', 100), oportunidadId } }) : null
        if (d.id && !anterior) throw new VozClienteError('Acción inexistente.', 404)
        if (accion.responsableId && !(await tx.empleado.findUnique({ where: { id: accion.responsableId }, select: { activo: true } }))?.activo) throw new VozClienteError('Responsable no disponible.')
        const ejecutadaAt = accion.estado === 'EJECUTADA' ? anterior?.ejecutadaAt ?? new Date() : null
        const nueva = anterior ? await tx.vozAccionOportunidad.update({ where: { id: anterior.id }, data: { ...accion, ejecutadaAt, version: { increment: 1 } } })
            : await tx.vozAccionOportunidad.create({ data: { ...accion, oportunidadId, ejecutadaAt } })
        await evento(tx, oportunidadId, anterior ? 'ACCION_MODIFICADA' : 'ACCION_CREADA', actorId, anterior, nueva, accion.cancelacionMotivo)
        return nueva
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function cambiarEvidencias(oportunidadId: string, input: unknown, actorId: string) {
    const d = objeto(input), v = version(d.version), ids = listaIds(d.opinionIds, 'Opiniones'), justificacion = texto(d.justificacion, 'Justificación', 1000)
    if (!['VINCULAR', 'DESVINCULAR'].includes(String(d.accion)) || !ids.length) throw new VozClienteError('Operación inválida.')
    return prisma.$transaction(async tx => {
        if (!(await tx.vozOportunidad.updateMany({ where: { id: oportunidadId, version: v }, data: { version: { increment: 1 } } })).count) throw new VozClienteError('La oportunidad cambió.', 409)
        if (d.accion === 'VINCULAR') {
            if (await tx.vozOpinion.count({ where: { id: { in: ids } } }) !== ids.length) throw new VozClienteError('Opinión inexistente.', 404)
            await tx.vozOportunidadOpinion.createMany({ data: ids.map(opinionId => ({ opinionId, oportunidadId })), skipDuplicates: true })
        } else await tx.vozOportunidadOpinion.deleteMany({ where: { oportunidadId, opinionId: { in: ids } } })
        const total = await tx.vozOportunidadOpinion.count({ where: { oportunidadId } })
        await tx.vozOportunidad.update({ where: { id: oportunidadId }, data: { casosDetectados: total } })
        await evento(tx, oportunidadId, d.accion as string, actorId, null, { opinionIds: ids, total }, justificacion)
        return { total }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function evaluarOportunidad(oportunidadId: string, input: unknown, actorId: string) {
    const d = objeto(input), v = version(d.version)
    const fechas = ['anteriorDesde', 'anteriorHasta', 'posteriorDesde', 'posteriorHasta'] as const
    const f = Object.fromEntries(fechas.map(k => [k, fechaArgentina(d[k], k)])) as Record<typeof fechas[number], string>
    const intervencion = fechaArgentina(d.intervencion, 'Intervención')
    if (f.anteriorDesde > f.anteriorHasta || f.posteriorDesde > f.posteriorHasta || f.anteriorHasta >= f.posteriorDesde || intervencion <= f.anteriorHasta || intervencion > f.posteriorDesde) throw new VozClienteError('Períodos inválidos o superpuestos.')
    const hoy = diaArgentinaSheet(new Date())!
    if (f.posteriorHasta > hoy) throw new VozClienteError('El período posterior no puede terminar en el futuro.')
    const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000) + 1
    const config = (await obtenerConfiguracionVoz()).valor as { muestraMinima: number; seguimientoDias: number }
    return prisma.$transaction(async tx => {
        const oportunidad = await tx.vozOportunidad.findUnique({ where: { id: oportunidadId }, select: { dimension: true, ubicacionId: true, modalidad: true, canal: true, productoClave: true, opiniones: { select: { opinionId: true } } } })
        if (!oportunidad) throw new VozClienteError('Oportunidad inexistente.', 404)
        if (!(await tx.vozOportunidad.updateMany({ where: { id: oportunidadId, version: v }, data: { version: { increment: 1 } } })).count) throw new VozClienteError('La oportunidad cambió.', 409)
        const medir = async (desde: string, hasta: string) => {
            const where: Prisma.VozOpinionWhereInput = { createdAt: { gte: rangoDiaArgentinaSheet(desde).gte, lt: rangoDiaArgentinaSheet(hasta).lt },
                ...(oportunidad.dimension === 'SUCURSAL' ? { ubicacionId: oportunidad.ubicacionId } : oportunidad.ubicacionId ? { ubicacionId: oportunidad.ubicacionId } : {}),
                ...(oportunidad.modalidad ? { modalidad: oportunidad.modalidad } : {}),
                ...(oportunidad.canal ? { pedidoExterno: { is: { canal: oportunidad.canal } } } : {}) }
            return { opiniones: await tx.vozOpinion.count({ where }), incidencias: await tx.vozOpinion.count({ where: { AND: [where, { id: { in: oportunidad.opiniones.map(x => x.opinionId) } }] } }), dias: dias(desde, hasta) }
        }
        const antes = await medir(f.anteriorDesde, f.anteriorHasta), despues = await medir(f.posteriorDesde, f.posteriorHasta)
        const tasas = tasasEfectividad(antes, despues, config.muestraMinima)
        const resultado = texto(d.resultado, 'Resultado', 30)
        if (!['PENDIENTE', 'EFECTIVA', 'PARCIAL', 'NO_EFECTIVA', 'EVIDENCIA_INSUFICIENTE'].includes(resultado)) throw new VozClienteError('Resultado inválido.')
        if ((!tasas.evidenciaSuficiente || despues.dias < config.seguimientoDias || oportunidad.dimension === 'PRODUCTO') && resultado !== 'EVIDENCIA_INSUFICIENTE') throw new VozClienteError('La muestra, duración o denominador del producto es insuficiente.')
        const e = await tx.vozEvaluacionOportunidad.create({ data: { oportunidadId, indicador: texto(d.indicador, 'Indicador', 500), ...f, intervencionAt: new Date(`${intervencion}T12:00:00-03:00`),
            opinionesAntes: antes.opiniones, incidenciasAntes: antes.incidencias, opinionesDespues: despues.opiniones, incidenciasDespues: despues.incidencias,
            tasaAntes: tasas.tasaAntes, tasaDespues: tasas.tasaDespues, variacionRelativa: tasas.variacionRelativa, variacionPuntos: tasas.variacionPuntos,
            resultado, esperado: opcional(d.esperado, 'Esperado', 2000), observado: opcional(d.observado, 'Observado', 2000),
            evaluacionResponsable: opcional(d.evaluacionResponsable, 'Evaluación'), evidencia: opcional(d.evidencia, 'Evidencia'), conclusion: texto(d.conclusion, 'Conclusión', 4000), actorId } })
        await evento(tx, oportunidadId, 'EVALUACION', actorId, null, e)
        return e
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}
