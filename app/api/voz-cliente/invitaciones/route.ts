import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { normalizarTexto } from '@/lib/google-sheets-caja'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { crearInvitacionParaPedido } from '@/lib/voz-cliente/invitaciones'
import { pedidosExternosVoz } from '@/lib/voz-cliente/pedidos-externos-servicio'
import { estadoInvitacion, objeto, texto, VozClienteError } from '@/lib/voz-cliente/reglas'

const headers = { 'Cache-Control': 'private, no-store' }
const campos = { id: true, venceAt: true, enviadaAt: true, revocadaAt: true, respondidaAt: true, createdAt: true,
    pedidoExterno: { select: { hoja: true, externalId: true } } } as const

export async function GET() {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const filas = await prisma.vozInvitacion.findMany({ select: campos, take: 100, orderBy: { createdAt: 'desc' } })
        return NextResponse.json(filas.map(f => ({ ...f, estado: estadoInvitacion(f) })), { headers })
    } catch (e) { return errorVoz(e) }
}

export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const d = objeto(await request.json())
        const referencia = { spreadsheetId: texto(d.spreadsheetId, 'Spreadsheet', 150), hoja: texto(d.hoja, 'Hoja', 80),
            externalId: texto(d.externalId, 'ID externo', 150) }
        const pedido = await pedidosExternosVoz.revalidar(referencia, texto(d.version, 'Versión', 64))
        const mapeo = pedido.ubicacionTexto ? await prisma.integracionSheetSucursal.findFirst({
            where: { ubicacionClave: normalizarTexto(pedido.ubicacionTexto), activo: true, ubicacion: { activo: true, tipo: 'LOCAL' } },
            select: { ubicacionId: true },
        }) : null
        const resultado = await crearInvitacionParaPedido({ ...pedido, ubicacionId: mapeo?.ubicacionId }, auth.user.id!, 7, prisma,
            { confirmarEntrega: d.confirmarEntrega === true, reemitir: d.reemitir === true, productos: pedido.productos })
        const digitos = pedido.telefono.replace(/[\s()+.-]/g, '')
        const telefonoWhatsApp = auth.user.rol === 'ADMIN' && process.env.VOZ_WHATSAPP_MANUAL === 'true'
            && d.contactoAutorizado === true && /^549[1-9]\d{9}$/.test(digitos) ? digitos : null
        return NextResponse.json({ invitacionId: resultado.invitacionId, venceAt: resultado.venceAt, estado: resultado.estado, telefonoWhatsApp, enlace: '/opinion/i/' + resultado.token }, { status: 201, headers })
    } catch (e) {
        if (e instanceof VozClienteError && /^[A-Z_]+$/.test(e.message)) return NextResponse.json({ codigo: e.message, error: e.message }, { status: e.status, headers })
        return errorVoz(e)
    }
}

export async function PATCH(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const d = objeto(await request.json())
        const id = texto(d.id, 'Invitación', 100)
        const revocar = d.accion === 'REVOCAR'
        if (!revocar && d.accion !== 'MARCAR_ENVIADA') throw new VozClienteError('Acción inválida.')
        const motivo = revocar ? texto(d.motivo, 'Motivo', 500) : null
        const actorId = auth.user.id!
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
        return NextResponse.json({ ok: true }, { headers })
    } catch (e) { return errorVoz(e) }
}
