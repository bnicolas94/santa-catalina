import { VozClienteError } from './reglas'

export function verificarOrigenVoz(request: Request) {
    const origin = request.headers.get('origin')
    const sitio = request.headers.get('sec-fetch-site')
    const configurados = [process.env.NEXTAUTH_URL, process.env.VOZ_URL_PUBLICA].flatMap(valor => {
        try { return valor ? [new URL(valor).origin] : [] } catch { return [] }
    })
    if (sitio === 'cross-site' || (origin !== null && !configurados.includes(origin))) {
        throw new VozClienteError('Origen de solicitud no autorizado.', 403)
    }
}
