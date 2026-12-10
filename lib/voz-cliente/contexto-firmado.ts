import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { AccesoPublico } from './publico-validacion'
import { VozClienteError } from './reglas'

const VIGENCIA_MS = 24 * 60 * 60 * 1000

function secretoServidor(secreto = process.env.NEXTAUTH_SECRET) {
    if (!secreto || secreto.length < 16) throw new Error('Falta configurar el secreto del servidor.')
    return secreto
}

function accesoHash(acceso: AccesoPublico) {
    return createHash('sha256').update(JSON.stringify(acceso)).digest('hex')
}

export function firmarContexto(formularioId: string, acceso: AccesoPublico, ahora = new Date(), secreto?: string) {
    const contenido = Buffer.from(JSON.stringify({ formularioId, accesoHash: accesoHash(acceso), emitidoAt: ahora.getTime() })).toString('base64url')
    const firma = createHmac('sha256', secretoServidor(secreto)).update(contenido).digest('base64url')
    return `${contenido}.${firma}`
}

export function verificarContexto(firmado: unknown, acceso: AccesoPublico, ahora = new Date(), secreto?: string) {
    if (typeof firmado !== 'string' || firmado.length > 512 || !/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(firmado)) throw new VozClienteError('Volvé a cargar el formulario.', 409)
    const [contenido, firma] = firmado.split('.')
    const esperada = createHmac('sha256', secretoServidor(secreto)).update(contenido).digest()
    const recibida = Buffer.from(firma, 'base64url')
    if (recibida.length !== esperada.length || recibida.toString('base64url') !== firma || !timingSafeEqual(recibida, esperada)) throw new VozClienteError('Volvé a cargar el formulario.', 409)
    let payload: { formularioId?: unknown; accesoHash?: unknown; emitidoAt?: unknown }
    try { payload = JSON.parse(Buffer.from(contenido, 'base64url').toString('utf8')) }
    catch { throw new VozClienteError('Volvé a cargar el formulario.', 409) }
    if (typeof payload.formularioId !== 'string' || payload.formularioId.length > 100 || payload.accesoHash !== accesoHash(acceso) ||
        typeof payload.emitidoAt !== 'number' || !Number.isSafeInteger(payload.emitidoAt) ||
        payload.emitidoAt > ahora.getTime() + 300_000 || ahora.getTime() - payload.emitidoAt > VIGENCIA_MS) {
        throw new VozClienteError('El formulario venció o cambió de enlace. Volvé a cargarlo.', 409)
    }
    return payload.formularioId
}
