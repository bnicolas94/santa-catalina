import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { obtenerConfiguracionVoz } from '@/lib/voz-cliente/configuracion'
import { estadoInvitacion, VozClienteError } from '@/lib/voz-cliente/reglas'
import { urlPublicaVoz } from '@/lib/voz-cliente/enlaces-generales'

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const { id } = await context.params
        const [i, config, eventos] = await Promise.all([
            prisma.vozInvitacion.findUnique({ where: { id }, select: { id: true, creadaPorId: true, createdAt: true,
                enviadaAt: true, venceAt: true, respondidaAt: true, revocadaAt: true, formulario: { select: { publicadaAt: true } } } }),
            obtenerConfiguracionVoz(),
            prisma.vozAuditoria.findMany({ where: { entidad: 'INVITACION', entidadId: id },
                select: { accion: true, actorId: true, createdAt: true, detalle: true }, take: 100, orderBy: { createdAt: 'desc' } }),
        ])
        if (!i) throw new VozClienteError('Invitación inexistente.', 404)
        const estado = estadoInvitacion(i)
        const compartir = ['GENERADA', 'ENVIADA'].includes(estado) && !!i.formulario.publicadaAt
            && config.valor.formularioVinculadoHabilitado === true && !!urlPublicaVoz('/')
        return NextResponse.json({ ...i, estado, compartir, eventos: eventos.map(({ detalle, ...evento }) => {
            const datos = detalle as Record<string, unknown> | null
            return { ...evento, motivo: typeof datos?.motivo === 'string' ? datos.motivo : null,
                anteriorId: typeof datos?.anteriorId === 'string' ? datos.anteriorId : null,
                entregaConfirmada: datos?.confirmacionManual === true }
        }) }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (e) { return errorVoz(e) }
}
