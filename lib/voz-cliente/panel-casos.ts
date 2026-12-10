import { Prisma, type VozEstadoCaso, type VozPrioridad } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { fechaArgentina, objeto, texto, VozClienteError, ESTADOS_CASO, PRIORIDADES } from './reglas'

export const TRANSICIONES: Record<VozEstadoCaso, VozEstadoCaso[]> = {
    NUEVA: ['REVISADA', 'PENDIENTE_CONTACTO', 'EN_GESTION', 'CERRADA_SIN_INTERVENCION'],
    REVISADA: ['PENDIENTE_CONTACTO', 'EN_GESTION', 'RESUELTA', 'CERRADA_SIN_INTERVENCION'],
    PENDIENTE_CONTACTO: ['EN_GESTION', 'RESUELTA', 'CERRADA_SIN_INTERVENCION'],
    EN_GESTION: ['PENDIENTE_CONTACTO', 'RESUELTA', 'CERRADA_SIN_INTERVENCION'],
    RESUELTA: ['EN_GESTION'],
    CERRADA_SIN_INTERVENCION: ['EN_GESTION'],
}
const terminal = (estado: VozEstadoCaso) => estado === 'RESUELTA' || estado === 'CERRADA_SIN_INTERVENCION'
const fechaSeguimiento = (input: unknown) => input ? new Date(`${fechaArgentina(input, 'Seguimiento')}T12:00:00-03:00`) : null
const campoOpcional = (input: unknown, nombre: string, max = 4000) => input === null ? null : texto(input, nombre, max, false) || null

export function validarCambioCaso(input: unknown, estadoActual: VozEstadoCaso, prioridadActual: VozPrioridad) {
    const d = objeto(input)
    if (!Number.isSafeInteger(d.version) || Number(d.version) < 1) throw new VozClienteError('Versión de caso inválida.')
    const permitidas = new Set(['version', 'estado', 'prioridad', 'responsableId', 'observacionInterna', 'inconveniente', 'productoAfectado', 'errorConfirmado', 'solucion', 'solucionAceptada', 'seguimiento', 'cierreMotivo', 'contacto', 'justificacion'])
    if (Object.keys(d).some(k => !permitidas.has(k))) throw new VozClienteError('Hay datos no permitidos.')
    const data: Prisma.VozCasoUpdateManyMutationInput = { version: { increment: 1 } }
    const anterior = estadoActual
    let nuevo = estadoActual
    const detalle: Record<string, unknown> = {}
    if ('estado' in d) {
        if (!ESTADOS_CASO.includes(d.estado as typeof ESTADOS_CASO[number])) throw new VozClienteError('Estado inválido.')
        nuevo = d.estado as VozEstadoCaso
        if (nuevo !== anterior && !TRANSICIONES[anterior].includes(nuevo)) throw new VozClienteError('Transición de estado no permitida.', 409)
        if (nuevo !== anterior) { data.estado = nuevo; detalle.estado = { antes: anterior, despues: nuevo } }
    }
    if ('prioridad' in d) {
        if (!PRIORIDADES.includes(d.prioridad as typeof PRIORIDADES[number])) throw new VozClienteError('Prioridad inválida.')
        if (d.prioridad !== prioridadActual) data.prioridad = d.prioridad as VozPrioridad
    }
    if ('responsableId' in d) data.responsableId = campoOpcional(d.responsableId, 'Responsable', 100)
    for (const campo of ['observacionInterna', 'inconveniente', 'solucion'] as const) if (campo in d) data[campo] = campoOpcional(d[campo], campo)
    if ('productoAfectado' in d) data.productoAfectado = campoOpcional(d.productoAfectado, 'Producto afectado', 150)
    if ('errorConfirmado' in d) { if (d.errorConfirmado !== null && typeof d.errorConfirmado !== 'boolean') throw new VozClienteError('Confirmación inválida.'); data.errorConfirmado = d.errorConfirmado }
    if ('solucionAceptada' in d) { if (d.solucionAceptada !== null && typeof d.solucionAceptada !== 'boolean') throw new VozClienteError('Aceptación inválida.'); data.solucionAceptada = d.solucionAceptada }
    if ('seguimiento' in d) data.seguimientoAt = fechaSeguimiento(d.seguimiento)
    if ('cierreMotivo' in d) data.cierreMotivo = campoOpcional(d.cierreMotivo, 'Motivo de cierre', 1000)
    if (d.contacto === true) data.contactoAt = new Date()
    else if ('contacto' in d) throw new VozClienteError('Contacto inválido.')
    const justificacion = campoOpcional(d.justificacion, 'Justificación', 1000)
    if (terminal(anterior) && nuevo !== anterior && !justificacion) throw new VozClienteError('Reabrir requiere justificación.')
    if (data.prioridad && !justificacion) throw new VozClienteError('Cambiar la prioridad requiere justificación.')
    if (nuevo === 'CERRADA_SIN_INTERVENCION' && nuevo !== anterior && !data.cierreMotivo) throw new VozClienteError('Indicá el motivo de cierre.')
    if (nuevo === 'RESUELTA' && nuevo !== anterior && !data.solucion) throw new VozClienteError('Documentá la solución antes de resolver.')
    if (nuevo === 'RESUELTA' && nuevo !== anterior) data.resueltaAt = new Date()
    if (terminal(anterior) && !terminal(nuevo)) data.resueltaAt = null
    if (Object.keys(data).length === 1) throw new VozClienteError('No se indicaron cambios.')
    return { version: Number(d.version), data, detalle, justificacion, estadoNuevo: nuevo, contacto: d.contacto === true }
}

export async function crearCaso(opinionId: string, actorId: string) {
    const id = texto(opinionId, 'Opinión', 100)
    return prisma.$transaction(async tx => {
        const opinion = await tx.vozOpinion.findUnique({ where: { id }, select: { prioridad: true, caso: { select: { id: true } } } })
        if (!opinion) throw new VozClienteError('Opinión no encontrada.', 404)
        if (opinion.caso) throw new VozClienteError('La opinión ya tiene un caso.', 409)
        // Un gestor puede clasificar manualmente una disconformidad aun con nota general alta.
        const caso = await tx.vozCaso.create({ data: { opinionId: id, prioridad: opinion.prioridad } })
        await tx.vozOpinion.update({ where: { id }, data: { revisadaAt: new Date() } })
        await tx.vozEventoCaso.create({ data: { casoId: caso.id, accion: 'CREAR', estadoDespues: 'NUEVA', actorId,
            detalle: { opinionId: id, prioridad: opinion.prioridad } } })
        return caso
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function cambiarCaso(casoId: string, input: unknown, actorId: string) {
    const id = texto(casoId, 'Caso', 100)
    return prisma.$transaction(async tx => {
        const actual = await tx.vozCaso.findUnique({ where: { id }, include: { opinion: { select: {
            deseaContacto: true, contactoTelefono: true, usarContactoPedido: true, pedidoExterno: { select: { telefonoCliente: true } },
        } } } })
        if (!actual) throw new VozClienteError('Caso no encontrado.', 404)
        const cambio = validarCambioCaso(input, actual.estado, actual.prioridad)
        if (cambio.contacto && (!actual.opinion.deseaContacto || !(actual.opinion.contactoTelefono || (actual.opinion.usarContactoPedido && actual.opinion.pedidoExterno?.telefonoCliente))))
            throw new VozClienteError('El cliente no autorizó contacto o no hay teléfono disponible.', 403)
        if (cambio.data.responsableId) {
            const responsable = await tx.empleado.findUnique({ where: { id: cambio.data.responsableId as string }, select: { activo: true } })
            if (!responsable?.activo) throw new VozClienteError('Responsable no disponible.')
        }
        if (cambio.data.prioridad) cambio.detalle.prioridad = { antes: actual.prioridad, despues: cambio.data.prioridad }
        for (const campo of ['responsableId', 'observacionInterna', 'inconveniente', 'productoAfectado', 'errorConfirmado', 'solucion', 'solucionAceptada', 'seguimientoAt', 'cierreMotivo'] as const) {
            if (campo in cambio.data) cambio.detalle[campo] = { antes: actual[campo], despues: cambio.data[campo] }
        }
        if (cambio.contacto) cambio.detalle.contacto = true
        if (cambio.justificacion) cambio.detalle.justificacion = cambio.justificacion
        const updated = await tx.vozCaso.updateMany({ where: { id, version: cambio.version }, data: cambio.data })
        if (!updated.count) throw new VozClienteError('El caso cambió en otra sesión. Recargá antes de editar.', 409)
        if (cambio.data.prioridad) await tx.vozOpinion.update({ where: { id: actual.opinionId }, data: { prioridad: cambio.data.prioridad as VozPrioridad } })
        await tx.vozEventoCaso.create({ data: { casoId: id, accion: cambio.contacto ? 'CONTACTO' : actual.estado !== cambio.estadoNuevo ? 'ESTADO' : 'ACTUALIZAR',
            estadoAntes: actual.estado, estadoDespues: cambio.estadoNuevo, actorId, detalle: cambio.detalle as Prisma.InputJsonValue } })
        return tx.vozCaso.findUniqueOrThrow({ where: { id } })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function registrarCompensacion(casoId: string, input: unknown, actorId: string) {
    const d = objeto(input), id = texto(casoId, 'Caso', 100)
    if (Object.keys(d).some(k => !['version', 'tipo', 'estado', 'importe', 'descripcion', 'observacion'].includes(k))) throw new VozClienteError('Hay datos no permitidos.')
    if (!Number.isSafeInteger(d.version) || Number(d.version) < 1) throw new VozClienteError('Versión inválida.')
    const tipo = texto(d.tipo, 'Tipo', 30), estado = texto(d.estado, 'Estado', 20)
    if (!['DESCUENTO', 'REPOSICION', 'VALE', 'REINTEGRO', 'OTRA'].includes(tipo) || !['OFRECIDA', 'ACEPTADA', 'APLICADA', 'RECHAZADA'].includes(estado)) throw new VozClienteError('Tipo o estado inválido.')
    const importe = d.importe == null || d.importe === '' ? null : Number(d.importe)
    if (importe !== null && (!Number.isFinite(importe) || importe < 0 || importe > 999999999999.99 || !/^\d+(\.\d{1,2})?$/.test(String(d.importe)))) throw new VozClienteError('Importe inválido.')
    const descripcion = texto(d.descripcion, 'Descripción', 1000), observacion = campoOpcional(d.observacion, 'Observación', 2000)
    return prisma.$transaction(async tx => {
        const caso = await tx.vozCaso.findUnique({ where: { id }, select: { version: true } })
        if (!caso) throw new VozClienteError('Caso no encontrado.', 404)
        const updated = await tx.vozCaso.updateMany({ where: { id, version: Number(d.version) }, data: { version: { increment: 1 } } })
        if (!updated.count) throw new VozClienteError('El caso cambió en otra sesión. Recargá antes de editar.', 409)
        const compensacion = await tx.vozCompensacion.create({ data: { casoId: id, tipo, estado, importe, descripcion, observacion, actorId } })
        await tx.vozEventoCaso.create({ data: { casoId: id, accion: 'COMPENSACION', actorId, detalle: { compensacionId: compensacion.id, tipo, estado, importe, descripcion, observacion } } })
        return compensacion
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}
