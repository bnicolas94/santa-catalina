import { Prisma, type VozEstadoOportunidad } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { objeto, texto, fechaArgentina, VozClienteError, PRIORIDADES, ESTADOS_OPORTUNIDAD } from './reglas'
import { identidadAspecto, identidadCategoria, listaIds, opcional, tasasEfectividad, TRANSICIONES_OPORTUNIDAD, validarAccion, validarCierreOportunidad, version } from './oportunidades-reglas'
import { obtenerConfiguracionVoz } from './configuracion'
import { diaArgentinaSheet, rangoDiaArgentinaSheet } from '@/lib/google-sheets-caja'
import { cargarOpiniones, medirSenal, type ConfigMotor } from './recurrencias'

const json = (v: unknown) => v as Prisma.InputJsonValue
const evento = (tx: Prisma.TransactionClient, oportunidadId: string, accion: string, actorId: string, antes: unknown, despues: unknown, justificacion?: string | null) =>
    tx.vozEventoOportunidad.create({ data: { oportunidadId, accion, actorId, antes: antes == null ? Prisma.JsonNull : json(antes), despues: despues == null ? Prisma.JsonNull : json(despues), justificacion } })

type Criterio = { tipo: 'SENAL'; clave: string; aspectosDisconformidad: string[] }
async function resolverCriterio(tx: Prisma.TransactionClient, raw: unknown, aspectosDisconformidad: string[]): Promise<Criterio | null> {
    if (raw == null) return null
    const d = objeto(raw), tipo = texto(d.tipo, 'Tipo de criterio', 30)
    if (tipo === 'CATEGORIA') {
        const c = await tx.vozCategoria.findUnique({ where: { id: texto(d.categoriaId, 'Categoría', 100) },
            select: { codigo: true, nombre: true, identidadSemantica: true, padre: { select: { codigo: true, nombre: true } } } })
        if (!c || c.codigo === 'ninguno') throw new VozClienteError('Categoría de medición inválida.')
        return { tipo: 'SENAL', clave: `C:${identidadCategoria(c)}`, aspectosDisconformidad }
    }
    if (tipo === 'ASPECTO') {
        const codigo = texto(d.codigo, 'Aspecto', 100)
        const p = await tx.vozPregunta.findFirst({ where: { codigo, tipo: 'ASPECTO' }, orderBy: { formulario: { numero: 'desc' } }, select: { texto: true } })
        if (!p) throw new VozClienteError('Aspecto inexistente.')
        return { tipo: 'SENAL', clave: identidadAspecto(codigo, p.texto), aspectosDisconformidad: [...new Set([...aspectosDisconformidad, codigo])] }
    }
    if (tipo === 'RIESGO_ALIMENTARIO') return { tipo: 'SENAL', clave: 'R:INOCUIDAD', aspectosDisconformidad }
    throw new VozClienteError('Criterio de medición inválido.')
}

async function recalcularIncidencias(tx: Prisma.TransactionClient, oportunidadId: string) {
    const vinculadas = await tx.vozOportunidadOpinion.findMany({ where: { oportunidadId }, select: { opinion: { select: { createdAt: true } } } })
    const total = vinculadas.length
    const ultimaIncidenciaAt = vinculadas.reduce<Date | null>((max, x) => !max || x.opinion.createdAt > max ? x.opinion.createdAt : max, null)
    await tx.vozOportunidad.update({ where: { id: oportunidadId }, data: { casosDetectados: total, ultimaIncidenciaAt } })
    return total
}

export async function crearOportunidad(input: unknown, actorId: string) {
    const d = objeto(input), opinionIds = listaIds(d.opinionIds, 'Opiniones')
    if (Object.keys(d).some(k => !['titulo', 'descripcion', 'categoriaId', 'ubicacionId', 'modalidad', 'prioridad', 'areaResponsable', 'responsableId', 'fechaLimite', 'opinionIds', 'casoId', 'riesgoAlimentario', 'criterioMedicion'].includes(k))) throw new VozClienteError('Campos no permitidos.')
    const prioridad = texto(d.prioridad ?? 'MEDIA', 'Prioridad', 20)
    if (!PRIORIDADES.includes(prioridad as typeof PRIORIDADES[number])) throw new VozClienteError('Prioridad inválida.')
    if (d.riesgoAlimentario !== undefined && typeof d.riesgoAlimentario !== 'boolean') throw new VozClienteError('Riesgo inválido.')
    return prisma.$transaction(async tx => {
        const config = (await obtenerConfiguracionVoz(tx)).valor as ConfigMotor
        const criterio = await resolverCriterio(tx, d.criterioMedicion, config.aspectosDisconformidad)
        if (d.casoId) {
            const caso = await tx.vozCaso.findUnique({ where: { id: texto(d.casoId, 'Caso', 100) }, select: { opinionId: true } })
            if (!caso) throw new VozClienteError('Caso inexistente.', 404)
            if (!opinionIds.includes(caso.opinionId)) opinionIds.push(caso.opinionId)
        }
        const opiniones = await tx.vozOpinion.findMany({ where: { id: { in: opinionIds } }, select: { id: true, riesgoAlimentario: true, createdAt: true } })
        if (opiniones.length !== opinionIds.length) throw new VozClienteError('Opinión inexistente.', 404)
        const responsableId = opcional(d.responsableId, 'Responsable', 100)
        if (responsableId && !(await tx.empleado.findUnique({ where: { id: responsableId }, select: { activo: true } }))?.activo) throw new VozClienteError('Responsable no disponible.')
        const ultimaIncidenciaAt = opiniones.reduce<Date | null>((max, o) => !max || o.createdAt > max ? o.createdAt : max, null)
        const oportunidad = await tx.vozOportunidad.create({ data: {
            titulo: texto(d.titulo, 'Título', 200), descripcion: opcional(d.descripcion, 'Descripción'), origen: 'MANUAL', creadaPorId: actorId,
            criterioMedicion: criterio ? json(criterio) : Prisma.JsonNull, senalClave: criterio?.clave ?? null,
            categoriaId: opcional(d.categoriaId, 'Categoría', 100), ubicacionId: opcional(d.ubicacionId, 'Sucursal', 100),
            modalidad: opcional(d.modalidad, 'Modalidad', 80), prioridad: prioridad as typeof PRIORIDADES[number],
            areaResponsable: opcional(d.areaResponsable, 'Área', 150), responsableId,
            fechaLimite: d.fechaLimite ? fechaArgentina(d.fechaLimite, 'Límite') : null,
            riesgoAlimentario: d.riesgoAlimentario === true || opiniones.some(o => o.riesgoAlimentario),
            casosDetectados: opinionIds.length, primeraDeteccionAt: new Date(), ultimaIncidenciaAt,
            opiniones: { create: opinionIds.map(opinionId => ({ opinionId })) },
        } })
        await evento(tx, oportunidad.id, 'CREACION_MANUAL', actorId, null, { opinionIds, titulo: oportunidad.titulo, prioridad, criterio })
        return oportunidad
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function cambiarOportunidad(id: string, input: unknown, actorId: string) {
    const d = objeto(input), v = version(d.version)
    const campos = ['titulo', 'descripcion', 'categoriaId', 'ubicacionId', 'modalidad', 'prioridad', 'areaResponsable', 'responsableId', 'fechaLimite', 'fechaSeguimiento', 'problema', 'causaPreliminar', 'investigacion', 'factores', 'causaRaiz', 'evidenciaCausa', 'loteConfirmadoId', 'criterioMedicion', 'estado', 'justificacion']
    if (Object.keys(d).some(k => k !== 'version' && !campos.includes(k))) throw new VozClienteError('Campos no permitidos.')
    return prisma.$transaction(async tx => {
        const actual = await tx.vozOportunidad.findUnique({ where: { id }, include: { acciones: true, relacionadas: { include: { acciones: true } }, evaluaciones: { orderBy: { createdAt: 'desc' }, take: 1 } } })
        if (!actual) throw new VozClienteError('Oportunidad inexistente.', 404)
        if (actual.principalId) throw new VozClienteError('Esta oportunidad fue consolidada. Gestionala desde la oportunidad principal.', 409)
        if (actual.version !== v) throw new VozClienteError('La oportunidad cambió. Recargá antes de editar.', 409)
        if (actual.estado === 'CERRADA' && (d.estado !== 'EN_ANALISIS' || Object.keys(d).some(k => !['version', 'estado', 'justificacion'].includes(k)))) throw new VozClienteError('Reabrí la oportunidad antes de modificarla.', 409)
        const data: Prisma.VozOportunidadUncheckedUpdateManyInput = { version: { increment: 1 } }
        for (const k of campos.filter(k => !['estado', 'justificacion', 'prioridad', 'fechaLimite', 'fechaSeguimiento', 'criterioMedicion'].includes(k))) {
            if (k in d) Object.assign(data, { [k]: k === 'titulo' ? texto(d[k], 'Título', 200) : opcional(d[k], k, ['categoriaId', 'ubicacionId', 'responsableId', 'loteConfirmadoId'].includes(k) ? 100 : k === 'modalidad' ? 80 : k === 'areaResponsable' ? 150 : 4000) })
        }
        if ('fechaLimite' in d) data.fechaLimite = d.fechaLimite ? fechaArgentina(d.fechaLimite, 'Límite') : null
        if ('fechaSeguimiento' in d) data.fechaSeguimiento = d.fechaSeguimiento ? fechaArgentina(d.fechaSeguimiento, 'Seguimiento') : null
        const justificacion = opcional(d.justificacion, 'Justificación', 1000)
        if ('criterioMedicion' in d) {
            const config = (await obtenerConfiguracionVoz(tx)).valor as ConfigMotor
            const criterio = await resolverCriterio(tx, d.criterioMedicion, config.aspectosDisconformidad)
            if (actual.criterioMedicion != null && JSON.stringify(actual.criterioMedicion) !== JSON.stringify(criterio) && !justificacion) {
                throw new VozClienteError('Modificar o quitar un criterio de medición existente requiere justificación.')
            }
            data.criterioMedicion = criterio ? json(criterio) : Prisma.JsonNull
            data.senalClave = criterio?.clave ?? null
        }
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
            const todasAcciones = [...actual.acciones, ...actual.relacionadas.flatMap(r => r.acciones)]
            if (nuevo === 'ACCION_PLANIFICADA' && !todasAcciones.length) throw new VozClienteError('Registrá un plan de acción.')
            if (nuevo === 'EN_EJECUCION' && !todasAcciones.some(a => a.estado === 'EN_EJECUCION' || a.estado === 'EJECUTADA')) throw new VozClienteError('Iniciá una acción.')
            if (nuevo === 'EN_SEGUIMIENTO' && todasAcciones.some(a => a.tipo === 'CORRECTIVA' && a.estado !== 'EJECUTADA' && (a.estado !== 'CANCELADA' || !a.cancelacionMotivo))) throw new VozClienteError('Ejecutá o cancelá justificadamente las acciones correctivas.')
            if (nuevo === 'CERRADA') {
                validarCierreOportunidad(todasAcciones, actual.evaluaciones[0], v, justificacion)
                data.cerradaAt = new Date(); data.claveActiva = null
            }
            if (actual.estado === 'CERRADA') { if (!justificacion) throw new VozClienteError('Reabrir requiere justificación.'); data.cerradaAt = null; if (actual.claveProblema) {
                if (await tx.vozOportunidad.findFirst({ where: { claveActiva: actual.claveProblema }, select: { id: true } })) throw new VozClienteError('Ya existe una oportunidad activa para esa señal.', 409)
                data.claveActiva = actual.claveProblema
            } }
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
        const parent = await tx.vozOportunidad.findUnique({ where: { id: oportunidadId }, select: { principalId: true, estado: true } })
        if (!parent) throw new VozClienteError('Oportunidad inexistente.', 404)
        if (parent.principalId) throw new VozClienteError('Esta oportunidad fue consolidada. Gestioná sus acciones desde la oportunidad principal.', 409)
        const updated = await tx.vozOportunidad.updateMany({ where: { id: oportunidadId, version: v, estado: { not: 'CERRADA' } }, data: { version: { increment: 1 } } })
        if (!updated.count) throw new VozClienteError('La oportunidad cambió o está cerrada.', 409)
        const anterior = d.id ? await tx.vozAccionOportunidad.findFirst({
            where: { id: texto(d.id, 'Acción', 100), OR: [{ oportunidadId }, { oportunidad: { principalId: oportunidadId } }] },
        }) : null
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
    if (!['VINCULAR', 'DESVINCULAR', 'REVERTIR_EXCLUSION'].includes(String(d.accion)) || !ids.length) throw new VozClienteError('Operación inválida.')
    return prisma.$transaction(async tx => {
        const parent = await tx.vozOportunidad.findUnique({ where: { id: oportunidadId }, select: { principalId: true } })
        if (!parent) throw new VozClienteError('Oportunidad inexistente.', 404)
        if (parent.principalId) throw new VozClienteError('Esta oportunidad fue consolidada. Gestioná sus evidencias desde la oportunidad principal.', 409)
        if (!(await tx.vozOportunidad.updateMany({ where: { id: oportunidadId, version: v, estado: { not: 'CERRADA' } }, data: { version: { increment: 1 } } })).count) throw new VozClienteError('La oportunidad cambió o está cerrada.', 409)
        if (d.accion === 'VINCULAR') {
            if (await tx.vozOpinion.count({ where: { id: { in: ids } } }) !== ids.length) throw new VozClienteError('Opinión inexistente.', 404)
            if (await tx.vozExclusionOportunidad.count({ where: { oportunidadId, opinionId: { in: ids }, revertidaAt: null } })) throw new VozClienteError('Revertí la exclusión antes de vincular.', 409)
            await tx.vozOportunidadOpinion.createMany({ data: ids.map(opinionId => ({ opinionId, oportunidadId })), skipDuplicates: true })
        } else if (d.accion === 'DESVINCULAR') {
            if (await tx.vozOportunidadOpinion.count({ where: { oportunidadId, opinionId: { in: ids } } }) !== ids.length) throw new VozClienteError('La opinión no está vinculada.', 404)
            await tx.vozOportunidadOpinion.deleteMany({ where: { oportunidadId, opinionId: { in: ids } } })
            for (const opinionId of ids) await tx.vozExclusionOportunidad.upsert({ where: { oportunidadId_opinionId: { oportunidadId, opinionId } },
                create: { oportunidadId, opinionId, motivo: justificacion, actorId }, update: { motivo: justificacion, actorId, creadaAt: new Date(), revertidaAt: null, revertidaPorId: null, reversionMotivo: null } })
        } else {
            const n = await tx.vozExclusionOportunidad.updateMany({ where: { oportunidadId, opinionId: { in: ids }, revertidaAt: null },
                data: { revertidaAt: new Date(), revertidaPorId: actorId, reversionMotivo: justificacion } })
            if (n.count !== ids.length) throw new VozClienteError('Exclusión inexistente o ya revertida.', 404)
        }
        const total = await recalcularIncidencias(tx, oportunidadId)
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
    return prisma.$transaction(async tx => {
        const config = (await obtenerConfiguracionVoz(tx)).valor as { muestraMinima: number; seguimientoDias: number }
        const oportunidad = await tx.vozOportunidad.findUnique({ where: { id: oportunidadId },
            select: { dimension: true, ubicacionId: true, modalidad: true, canal: true, productoClave: true, criterioMedicion: true, estado: true, principalId: true,
                acciones: { select: { estado: true } }, relacionadas: { select: { acciones: { select: { estado: true } } } } } })
        if (!oportunidad) throw new VozClienteError('Oportunidad inexistente.', 404)
        if (oportunidad.principalId) throw new VozClienteError('Esta oportunidad fue consolidada. Evaluá la oportunidad principal.', 409)
        if (oportunidad.estado === 'CERRADA') throw new VozClienteError('Reabrí la oportunidad antes de evaluarla.', 409)
        if (!(await tx.vozOportunidad.updateMany({ where: { id: oportunidadId, version: v }, data: { version: { increment: 1 } } })).count) throw new VozClienteError('La oportunidad cambió.', 409)
        const medir = async (desde: string, hasta: string) => {
            const todas = await cargarOpiniones(rangoDiaArgentinaSheet(desde).gte, tx, rangoDiaArgentinaSheet(hasta).lt)
            const alcance = todas.filter(o => (oportunidad.dimension !== 'SUCURSAL' && !oportunidad.ubicacionId || o.ubicacionId === oportunidad.ubicacionId)
                && (!oportunidad.modalidad || o.modalidad === oportunidad.modalidad) && (!oportunidad.canal || o.pedidoExterno?.canal === oportunidad.canal))
            const criterio = oportunidad.criterioMedicion as Criterio | null
            const medido = medirSenal(alcance, criterio?.tipo === 'SENAL' && typeof criterio.clave === 'string' ? criterio.clave : null,
                Array.isArray(criterio?.aspectosDisconformidad) ? criterio.aspectosDisconformidad : [])
            return { ...medido, dias: dias(desde, hasta) }
        }
        const antes = await medir(f.anteriorDesde, f.anteriorHasta), despues = await medir(f.posteriorDesde, f.posteriorHasta)
        const tasas = tasasEfectividad(antes, despues, config.muestraMinima)
        const resultado = texto(d.resultado, 'Resultado', 30)
        if (!['PENDIENTE', 'EFECTIVA', 'PARCIAL', 'NO_EFECTIVA', 'EVIDENCIA_INSUFICIENTE'].includes(resultado)) throw new VozClienteError('Resultado inválido.')
        const criterio = oportunidad.criterioMedicion as Criterio | null
        if ((!criterio || !tasas.evidenciaSuficiente || despues.dias < config.seguimientoDias || oportunidad.dimension === 'PRODUCTO') && resultado !== 'EVIDENCIA_INSUFICIENTE') throw new VozClienteError('La muestra, duración, criterio o denominador es insuficiente.')
        const accionesTotales = [...oportunidad.acciones, ...oportunidad.relacionadas.flatMap(r => r.acciones)]
        const accionesAbiertas = accionesTotales.filter(a => a.estado === 'PENDIENTE' || a.estado === 'EN_EJECUCION').length
        const e = await tx.vozEvaluacionOportunidad.create({ data: { oportunidadId, indicador: texto(d.indicador, 'Indicador', 500), ...f, intervencionAt: new Date(`${intervencion}T12:00:00-03:00`),
            criterio: criterio ? json({ ...criterio, dimension: oportunidad.dimension, ubicacionId: oportunidad.ubicacionId, modalidad: oportunidad.modalidad, canal: oportunidad.canal, muestraMinima: config.muestraMinima, seguimientoDias: config.seguimientoDias, accionesAbiertasAlEvaluar: accionesAbiertas }) : Prisma.JsonNull,
            oportunidadVersion: v + 1,
            medicionDisponible: !!criterio,
            opinionesAntes: antes.opiniones, incidenciasAntes: criterio ? antes.incidencias : 0, opinionesDespues: despues.opiniones, incidenciasDespues: criterio ? despues.incidencias : 0,
            tasaAntes: criterio ? tasas.tasaAntes : null, tasaDespues: criterio ? tasas.tasaDespues : null,
            variacionRelativa: criterio ? tasas.variacionRelativa : null, variacionPuntos: criterio ? tasas.variacionPuntos : null,
            resultado, esperado: opcional(d.esperado, 'Esperado', 2000), observado: opcional(d.observado, 'Observado', 2000),
            evaluacionResponsable: opcional(d.evaluacionResponsable, 'Evaluación'), evidencia: opcional(d.evidencia, 'Evidencia'), conclusion: texto(d.conclusion, 'Conclusión', 4000), actorId } })
        await evento(tx, oportunidadId, 'EVALUACION', actorId, null, e)
        if (resultado === 'NO_EFECTIVA' && oportunidad.estado !== 'EN_ANALISIS') {
            await tx.vozOportunidad.update({ where: { id: oportunidadId }, data: { estado: 'EN_ANALISIS' } })
            await evento(tx, oportunidadId, 'RETORNO_A_ANALISIS', actorId, oportunidad.estado, 'EN_ANALISIS', 'Evaluación no efectiva')
        }
        return e
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function consolidarOportunidades(principalId: string, input: unknown, actorId: string) {
    const d = objeto(input), secundariaId = texto(d.secundariaId, 'Oportunidad relacionada', 100)
    const principalVersion = version(d.principalVersion), secundariaVersion = version(d.secundariaVersion)
    const justificacion = texto(d.justificacion, 'Justificación', 1000)
    if (principalId === secundariaId) throw new VozClienteError('Seleccioná dos oportunidades distintas.')
    return prisma.$transaction(async tx => {
        // Ambas direcciones adquieren las mismas filas en el mismo orden.
        // Evita el ciclo A espera B / B espera A sin reducir el aislamiento.
        try {
            await tx.$queryRaw`SELECT id FROM voz_oportunidades WHERE id IN (${principalId}, ${secundariaId}) ORDER BY id FOR UPDATE`
        } catch (error) {
            // $queryRaw representa la serialización como P2010, no P2034.
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2010'
                && ['40001', '40P01'].includes(String(error.meta?.code))) {
                throw new VozClienteError('Las oportunidades cambiaron en otra operación. Recargá antes de consolidar.', 409)
            }
            throw error
        }
        const [principal, secundaria] = await Promise.all([
            tx.vozOportunidad.findUnique({ where: { id: principalId }, include: { opiniones: true, exclusiones: { where: { revertidaAt: null } } } }),
            tx.vozOportunidad.findUnique({ where: { id: secundariaId }, include: { opiniones: true, exclusiones: { where: { revertidaAt: null } } } }),
        ])
        if (!principal || !secundaria) throw new VozClienteError('Oportunidad inexistente.', 404)
        if (principal.version !== principalVersion || secundaria.version !== secundariaVersion) throw new VozClienteError('Las oportunidades cambiaron.', 409)
        if (principal.principalId || secundaria.principalId || principal.estado === 'CERRADA' || secundaria.estado === 'CERRADA') throw new VozClienteError('Sólo pueden consolidarse oportunidades principales abiertas.', 409)
        if (await tx.vozOportunidad.count({ where: { principalId: secundariaId } })) throw new VozClienteError('La secundaria ya agrupa otras oportunidades.', 409)
        const enPrincipal = new Set(principal.opiniones.map(x => x.opinionId))
        const excluidas = new Set([...principal.exclusiones, ...secundaria.exclusiones].map(x => x.opinionId))
        for (const exclusion of secundaria.exclusiones) {
            if (enPrincipal.has(exclusion.opinionId)) continue
            await tx.vozExclusionOportunidad.upsert({ where: { oportunidadId_opinionId: { oportunidadId: principalId, opinionId: exclusion.opinionId } },
                create: { oportunidadId: principalId, opinionId: exclusion.opinionId, motivo: `Consolidada: ${exclusion.motivo}`.slice(0, 1000), actorId },
                update: { motivo: `Consolidada: ${exclusion.motivo}`.slice(0, 1000), actorId, creadaAt: new Date(), revertidaAt: null, revertidaPorId: null, reversionMotivo: null } })
        }
        const opinionIds = secundaria.opiniones.map(x => x.opinionId).filter(id => !excluidas.has(id))
        await tx.vozOportunidadOpinion.createMany({ data: opinionIds.map(opinionId => ({ oportunidadId: principalId, opinionId })), skipDuplicates: true })
        const vinculadas = await tx.vozOportunidadOpinion.findMany({ where: { oportunidadId: principalId }, select: { opinion: { select: { createdAt: true } } } })
        const total = vinculadas.length
        const ultimaIncidenciaAt = vinculadas.reduce<Date | null>((max, x) => !max || x.opinion.createdAt > max ? x.opinion.createdAt : max, principal.ultimaIncidenciaAt)
        const actualizado = await tx.vozOportunidad.updateMany({ where: { id: principalId, version: principalVersion }, data: {
            version: { increment: 1 }, casosDetectados: total, riesgoAlimentario: principal.riesgoAlimentario || secundaria.riesgoAlimentario,
            ultimaIncidenciaAt: !ultimaIncidenciaAt || (secundaria.ultimaIncidenciaAt && secundaria.ultimaIncidenciaAt > ultimaIncidenciaAt) ? secundaria.ultimaIncidenciaAt : ultimaIncidenciaAt,
        } })
        const vinculada = await tx.vozOportunidad.updateMany({ where: { id: secundariaId, version: secundariaVersion }, data: { principalId, version: { increment: 1 }, claveActiva: null } })
        if (!actualizado.count || !vinculada.count) throw new VozClienteError('Consolidación concurrente.', 409)
        await evento(tx, principalId, 'CONSOLIDACION_PRINCIPAL', actorId, null, { secundariaId, opinionIds, total }, justificacion)
        await evento(tx, secundariaId, 'CONSOLIDADA_EN', actorId, null, { principalId }, justificacion)
        return { principalId, secundariaId, total }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}
