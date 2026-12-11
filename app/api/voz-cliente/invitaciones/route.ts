import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { urlPublicaVoz } from '@/lib/voz-cliente/enlaces-generales'
import { telefonoManual, ubicacionInequivoca } from '@/lib/voz-cliente/invitaciones-reglas'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { normalizarTexto } from '@/lib/google-sheets-caja'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { crearInvitacionParaPedido, gestionarInvitacion } from '@/lib/voz-cliente/invitaciones'
import { pedidosExternosVoz } from '@/lib/voz-cliente/pedidos-externos-servicio'
import { objeto, texto, VozClienteError } from '@/lib/voz-cliente/reglas'

const headers = { 'Cache-Control': 'private, no-store' }
export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const d = objeto(await leerJsonVoz(request))
        const referencia = { spreadsheetId: texto(d.spreadsheetId, 'Spreadsheet', 150), hoja: texto(d.hoja, 'Hoja', 80),
            externalId: texto(d.externalId, 'ID externo', 150) }
        const origen = urlPublicaVoz('/')
        if (!origen) throw new VozClienteError('Configurá VOZ_URL_PUBLICA antes de generar invitaciones.', 503)
        const pedido = await pedidosExternosVoz.revalidar(referencia, texto(d.version, 'Versión', 64))
        const mapeo = pedido.ubicacionTexto ? await prisma.integracionSheetSucursal.findMany({
            where: { ubicacionClave: normalizarTexto(pedido.ubicacionTexto), activo: true, ubicacion: { activo: true, tipo: 'LOCAL' } },
            select: { ubicacionId: true }, take: 2,
        }) : []
        const resultado = await crearInvitacionParaPedido({ ...pedido, ubicacionId: ubicacionInequivoca(mapeo) }, auth.user.id!, 7, prisma,
            { confirmarEntrega: d.confirmarEntrega === true, reemitir: d.reemitir === true, productos: pedido.productos })
        const telefonoWhatsApp = telefonoManual(pedido.telefono, auth.user.rol, process.env.VOZ_WHATSAPP_MANUAL === 'true', d.contactoAutorizado === true)
        return NextResponse.json({ invitacionId: resultado.invitacionId, venceAt: resultado.venceAt, estado: resultado.estado, telefonoWhatsApp, enlace: new URL('/opinion/i/' + resultado.token, origen).href }, { status: 201, headers })
    } catch (e) {
        if (e instanceof VozClienteError && /^[A-Z_]+$/.test(e.message)) return NextResponse.json({ codigo: e.message, error: e.message }, { status: e.status, headers })
        return errorVoz(e)
    }
}

export async function PATCH(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const d = objeto(await leerJsonVoz(request))
        const id = texto(d.id, 'Invitación', 100)
        const revocar = d.accion === 'REVOCAR'
        if (!revocar && d.accion !== 'MARCAR_ENVIADA') throw new VozClienteError('Acción inválida.')
        const motivo = revocar ? texto(d.motivo, 'Motivo', 500) : null
        const actorId = auth.user.id!
        await gestionarInvitacion(id, actorId, revocar, motivo)
        return NextResponse.json({ ok: true }, { headers })
    } catch (e) { return errorVoz(e) }
}
