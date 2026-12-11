import { obtenerConfiguracionVoz } from '@/lib/voz-cliente/configuracion'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { motivosDisponibilidad, urlEnlaceGeneral } from '@/lib/voz-cliente/enlaces-generales'
import { pngQr, pngQrLocal, svgQr, svgQrLocal } from '@/lib/voz-cliente/enlaces-qr'
import { texto, VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const params = new URL(request.url).searchParams
        const id = texto(params.get('id'), 'Enlace', 100)
        const formato = params.get('formato') ?? 'png'
        if (!['png', 'svg', 'url'].includes(formato)) throw new VozClienteError('Formato inválido.')
        const enlace = await prisma.vozEnlaceGeneral.findUnique({ where: { id }, include: { ubicacion: true } })
        if (!enlace) throw new VozClienteError('Enlace inexistente.', 404)
        const url = urlEnlaceGeneral(enlace.codigo)
        if (!url) throw new VozClienteError('Configurá VOZ_URL_PUBLICA con el origen HTTPS público del ERP.', 503)
        const [config, publicados] = await Promise.all([obtenerConfiguracionVoz(),
            prisma.vozFormularioVersion.count({ where: { publicadaAt: { not: null } } })])
        const motivos = motivosDisponibilidad(enlace, config.valor, publicados > 0, url)
        if (motivos.length) return Response.json({ error: 'El QR no está disponible para distribuir.', motivos }, {
            status: 409, headers: { 'Cache-Control': 'private, no-store' },
        })
        const pruebaLocal = process.env.NODE_ENV !== 'production' && process.env.VOZ_LOCAL_QR === 'true'
        if (formato === 'url') return Response.json({ url, pruebaLocal }, { headers: { 'Cache-Control': 'private, no-store' } })
        const cuerpo = formato === 'svg'
            ? await (pruebaLocal ? svgQrLocal(url) : svgQr(url))
            : new Uint8Array(await (pruebaLocal ? pngQrLocal(url) : pngQr(url)))
        const nombreArchivo = pruebaLocal ? `santa-catalina-qr-prueba-local.${formato}` : `santa-catalina-qr.${formato}`
        return new Response(cuerpo, { headers: {
            'Content-Type': formato === 'svg' ? 'image/svg+xml' : 'image/png',
            'Cache-Control': 'private, no-store',
            'Content-Disposition': (params.get('descarga') === '1' ? 'attachment' : 'inline') + `; filename="${nombreArchivo}"`,
        } })
    } catch (e) { return errorVoz(e) }
}
