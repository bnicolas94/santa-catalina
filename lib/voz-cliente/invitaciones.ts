import { Prisma, type PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { estadoInvitacion, hashToken, tokenNuevo, validarReferenciaPedido, VozClienteError } from './reglas'

// Recibe sólo una fila normalizada por un adaptador de servidor. No expone una
// API que permita al navegador inventar pedidos externos.
export async function crearInvitacionParaPedido(referencia: unknown, actorId: string, vigenciaDias: number, db: Pick<PrismaClient, '$transaction'> = prisma) {
    const pedido = validarReferenciaPedido(referencia)
    if (pedido.estadoFuente?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() !== 'entregado') {
        throw new VozClienteError('El pedido no figura como entregado en la fuente.')
    }
    if (!Number.isSafeInteger(vigenciaDias) || vigenciaDias < 1 || vigenciaDias > 30) throw new VozClienteError('Vigencia inválida.')
    for (let intento = 0; intento < 3; intento++) {
        const token = tokenNuevo()
        try {
            return await db.$transaction(async tx => {
                const externo = await tx.vozPedidoExterno.upsert({
                    where: { spreadsheetId_hoja_externalId: { spreadsheetId: pedido.spreadsheetId, hoja: pedido.hoja, externalId: pedido.externalId } },
                    create: { ...pedido, productos: pedido.productos }, update: {},
                })
                await tx.$queryRaw`SELECT id FROM voz_pedidos_externos WHERE id = ${externo.id} FOR UPDATE`
                if (await tx.vozOpinion.findUnique({ where: { pedidoExternoId: externo.id }, select: { id: true } })) {
                    throw new VozClienteError('Este pedido ya tiene una opinión vinculada.', 409)
                }
                const anterior = await tx.vozInvitacion.findFirst({ where: { pedidoExternoId: externo.id, revocadaAt: null, respondidaAt: null, venceAt: { gt: new Date() } }, select: { id: true } })
                if (anterior) throw new VozClienteError('Ya existe una invitación vigente para este pedido.', 409)
                const formulario = await tx.vozFormularioVersion.findFirst({ where: { publicadaAt: { not: null } }, orderBy: { numero: 'desc' }, select: { id: true } })
                if (!formulario) throw new VozClienteError('Primero inicializá el formulario de opiniones.', 409)
                const invitacion = await tx.vozInvitacion.create({ data: { pedidoExternoId: externo.id, formularioId: formulario.id, tokenHash: hashToken(token),
                    venceAt: new Date(Date.now() + vigenciaDias * 86_400_000), creadaPorId: actorId } })
                await tx.vozAuditoria.create({ data: { entidad: 'INVITACION', entidadId: invitacion.id, accion: 'CREAR', actorId,
                    detalle: { pedidoExternoId: externo.id, venceAt: invitacion.venceAt.toISOString() } } })
                return { invitacionId: invitacion.id, token, venceAt: invitacion.venceAt, estado: estadoInvitacion(invitacion) }
            }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && intento < 2) continue
            throw error
        }
    }
    throw new VozClienteError('No se pudo generar la invitación por cambios simultáneos.', 409)
}
