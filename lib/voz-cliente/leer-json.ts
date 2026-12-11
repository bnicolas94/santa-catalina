import { verificarOrigenVoz } from './origen'
import { VozClienteError } from './reglas'

export async function leerJsonVoz(request: Request, maximo = 128_000): Promise<unknown> {
    if (!new URL(request.url).pathname.includes('/publico/')) verificarOrigenVoz(request)
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
        throw new VozClienteError('Se requiere un cuerpo JSON.', 415)
    }
    if (Number(request.headers.get('content-length')) > maximo) throw new VozClienteError('Solicitud demasiado extensa.', 413)
    const lector = request.body?.getReader()
    const decoder = new TextDecoder()
    let bytes = 0
    let contenido = ''
    if (lector) {
        try {
            for (;;) {
                const { done, value } = await lector.read()
                if (done) break
                bytes += value.byteLength
                if (bytes > maximo) {
                    await lector.cancel()
                    throw new VozClienteError('Solicitud demasiado extensa.', 413)
                }
                contenido += decoder.decode(value, { stream: true })
            }
        } finally { lector.releaseLock() }
    }
    return JSON.parse(contenido + decoder.decode())
}
