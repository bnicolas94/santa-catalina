import { fotografiaCoincide } from './invitaciones-reglas'
import { obtenerConfiguracionVoz } from './configuracion'
import { normalizarTexto } from '@/lib/google-sheets-caja'
import { Prisma, type PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { estadoInvitacion, hashToken, tokenNuevo, validarReferenciaPedido, VozClienteError } from './reglas'

// Recibe sólo una fila normalizada por un adaptador de servidor. No expone una
// API que permita al navegador inventar pedidos externos.
export async function crearInvitacionParaPedido(referencia: unknown, actorId: string, vigenciaDias: number, db: Pick<PrismaClient, '$transaction'> = prisma, opciones?: { confirmarEntrega: boolean; reemitir: boolean; productos: Prisma.InputJsonValue }) {
    const pedido = validarReferenciaPedido(referencia)
    const estado = normalizarTexto(pedido.estadoFuente)
    const confirmacionManual = estado !== 'entregado'
    if (/^cancelad|^anulad/.test(estado)) throw new VozClienteError('PEDIDO_CANCELADO', 409)
    if (confirmacionManual && (!opciones?.confirmarEntrega || (estado && !['sin estado', 'desconocido'].includes(estado)))) {
        throw new VozClienteError('El pedido no figura como entregado en la fuente.', 409)
    }
    if (!Number.isSafeInteger(vigenciaDias) || vigenciaDias < 1 || vigenciaDias > 30) throw new VozClienteError('Vigencia inválida.')
    for (let intento = 0; intento < 3; intento++) {
        const token = tokenNuevo()
        try {
            return await db.$transaction(async tx => {
                const vigencia = opciones ? (await obtenerConfiguracionVoz(tx)).valor : null
                if (vigencia && vigencia.formularioVinculadoHabilitado !== true) {
                    throw new VozClienteError('El formulario vinculado está deshabilitado.', 409)
                }
                const externo = await tx.vozPedidoExterno.upsert({
                    where: { spreadsheetId_hoja_externalId: { spreadsheetId: pedido.spreadsheetId, hoja: pedido.hoja, externalId: pedido.externalId } },
                    create: { ...pedido, productos: opciones?.productos ?? pedido.productos }, update: {},
                })
                await tx.$queryRaw`SELECT id FROM voz_pedidos_externos WHERE id = ${externo.id} FOR UPDATE`
                if (await tx.vozOpinion.findUnique({ where: { pedidoExternoId: externo.id }, select: { id: true } })) {
                    throw new VozClienteError('Este pedido ya tiene una opinión vinculada.', 409)
                }
                const anterior = await tx.vozInvitacion.findFirst({ where: { pedidoExternoId: externo.id, revocadaAt: null, respondidaAt: null, venceAt: { gt: new Date() } }, select: { id: true } })
                if (anterior) throw new VozClienteError('Ya existe una invitación vigente para este pedido.', 409)
                const previa = opciones ? await tx.vozInvitacion.findFirst({
                    where: { pedidoExternoId: externo.id }, orderBy: { createdAt: 'desc' },
                    select: { id: true },
                }) : null
                if (opciones && !!previa !== opciones.reemitir) {
                    throw new VozClienteError('Confirmá expresamente una reemisión si ya existe un enlace anterior.', 409)
                }
                if (previa) {
                    const campos = ['fechaCompra', 'fechaEntrega', 'ubicacionId', 'ubicacionTexto', 'modalidad', 'canal', 'estadoFuente'] as const
                    if (!fotografiaCoincide(externo, pedido,
                        [...campos.map(c => externo[c]), externo.productos],
                        [...campos.map(c => pedido[c]), opciones?.productos ?? pedido.productos])) {
                        throw new VozClienteError('FOTOGRAFIA_NO_COINCIDE', 409)
                    }
                    const respondida = await tx.vozInvitacion.count({ where: { pedidoExternoId: externo.id, respondidaAt: { not: null } } })
                    if (respondida) throw new VozClienteError('Ya existe una invitación respondida.', 409)
                    await tx.vozInvitacion.updateMany({ where: { pedidoExternoId: externo.id, revocadaAt: null, respondidaAt: null },
                        data: { revocadaAt: new Date(), revocadaPorId: actorId } })
                }
                const formulario = await tx.vozFormularioVersion.findFirst({ where: { publicadaAt: { not: null } }, orderBy: { numero: 'desc' }, select: { id: true } })
                if (!formulario) throw new VozClienteError('Primero inicializá el formulario de opiniones.', 409)
                const invitacion = await tx.vozInvitacion.create({ data: { pedidoExternoId: externo.id, formularioId: formulario.id, tokenHash: hashToken(token),
                    venceAt: new Date(Date.now() + (typeof vigencia?.vigenciaEnlaceDias === 'number' ? vigencia.vigenciaEnlaceDias : vigenciaDias) * 86_400_000), creadaPorId: actorId } })
                await tx.vozAuditoria.create({ data: { entidad: 'INVITACION', entidadId: invitacion.id, accion: previa ? 'REEMITIR' : 'CREAR', actorId,
                    detalle: { anteriorId: previa?.id ?? null, confirmacionManual, formularioId: formulario.id, pedidoExternoId: externo.id, venceAt: invitacion.venceAt.toISOString() } } })
                return { invitacionId: invitacion.id, token, venceAt: invitacion.venceAt, estado: estadoInvitacion(invitacion) }
            }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && intento < 2) continue
            throw error
        }
    }
    throw new VozClienteError('No se pudo generar la invitación por cambios simultáneos.', 409)
}

export async function gestionarInvitacion(id: string, actorId: string, revocar: boolean, motivo: string | null) {
    if (revocar && !motivo?.trim()) throw new VozClienteError('Indicá un motivo de revocación.')
    await prisma.$transaction(async tx => {
        const ahora = new Date()
        const cambio = await tx.vozInvitacion.updateMany({
            where: { id, revocadaAt: null, respondidaAt: null, ...(revocar ? {} : { enviadaAt: null, venceAt: { gt: ahora } }) },
            data: revocar ? { revocadaAt: ahora, revocadaPorId: actorId } : { enviadaAt: ahora, enviadaPorId: actorId },
        })
        if (!cambio.count) throw new VozClienteError('No se puede aplicar la acción al estado actual.', 409)
        await tx.vozAuditoria.create({ data: { entidad: 'INVITACION', entidadId: id, accion: revocar ? 'REVOCAR' : 'MARCAR_ENVIADA',
            actorId, detalle: { motivo } } })
    })
}
