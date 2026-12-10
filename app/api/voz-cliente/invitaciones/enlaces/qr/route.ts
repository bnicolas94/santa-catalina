import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { urlEnlaceGeneral } from '@/lib/voz-cliente/enlaces-generales'
import { pngQr, svgQr } from '@/lib/voz-cliente/enlaces-qr'
import { texto, VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const params = new URL(request.url).searchParams
        const id = texto(params.get('id'), 'Enlace', 100)
        const formato = params.get('formato') ?? 'png'
        if (formato !== 'png' && formato !== 'svg') throw new VozClienteError('Formato inválido.')
        const enlace = await prisma.vozEnlaceGeneral.findUnique({ where: { id }, select: { codigo: true } })
        if (!enlace) throw new VozClienteError('Enlace inexistente.', 404)
        const url = urlEnlaceGeneral(enlace.codigo)
        if (!url) throw new VozClienteError('Configurá VOZ_URL_PUBLICA con el origen HTTPS público del ERP.', 503)
        const cuerpo = formato === 'svg' ? await svgQr(url) : new Uint8Array(await pngQr(url))
        return new Response(cuerpo, { headers: {
            'Content-Type': formato === 'svg' ? 'image/svg+xml' : 'image/png',
            'Cache-Control': 'private, no-store',
            'Content-Disposition': (params.get('descarga') === '1' ? 'attachment' : 'inline') + '; filename="santa-catalina-qr.' + formato + '"',
        } })
    } catch (e) { return errorVoz(e) }
}
