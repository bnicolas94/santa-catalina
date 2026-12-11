import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { fechaArgentina, objeto, texto, tokenNuevo, VozClienteError } from './reglas'

const ORIGENES = ['MOSTRADOR', 'PACKAGING', 'CARTELERIA', 'REDES_SOCIALES', 'CAMPANA', 'INSTITUCIONAL', 'OTRO']

export function urlPublicaVoz(ruta: string, base = process.env.VOZ_URL_PUBLICA) {
    if (!base) return null
    try {
        const url = new URL(base)
        const hostLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1'
            || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)\d+\.\d+$/.test(url.hostname)
        const pruebaLocal = process.env.NODE_ENV !== 'production' && process.env.VOZ_LOCAL_QR === 'true' && hostLocal
        if ((!pruebaLocal && (url.protocol !== 'https:' || !url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname)))
            || (pruebaLocal && url.protocol !== 'http:' && url.protocol !== 'https:')
            || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null
        return new URL(ruta, url).href
    } catch { return null }
}

export async function guardarEnlaceGeneral(input: unknown, actorId: string) {
    const d = objeto(input)
    const id = texto(d.id, 'Enlace', 100, false)
    if (typeof d.activo !== 'boolean') throw new VozClienteError('Indicá si el enlace está activo.')
    const activo = d.activo
    const nombre = texto(d.nombre, 'Nombre', 120)
    const descripcion = texto(d.descripcion, 'Descripción', 500, false) || null
    const venceAt = d.vence ? new Date(fechaArgentina(d.vence, 'Vencimiento') + 'T23:59:59.999-03:00') : null
    return prisma.$transaction(async tx => {
        if (!id) {
            const origen = texto(d.origen, 'Origen', 30)
            if (!ORIGENES.includes(origen)) throw new VozClienteError('Origen inválido.')
            const ubicacionId = texto(d.ubicacionId, 'Sucursal', 100, false) || null
            if (ubicacionId && !await tx.ubicacion.findFirst({ where: { id: ubicacionId, activo: true, tipo: 'LOCAL' }, select: { id: true } })) {
                throw new VozClienteError('Sucursal inválida.')
            }
            const campana = texto(d.campana, 'Campaña', 120, false) || null
            const enlace = await tx.vozEnlaceGeneral.create({ data: {
                codigo: tokenNuevo(), nombre, descripcion, venceAt, activo, origen, ubicacionId, campana, creadoPorId: actorId,
            } })
            await tx.vozAuditoria.create({ data: { entidad: 'ENLACE_GENERAL', entidadId: enlace.id, accion: 'CREAR', actorId,
                detalle: { origen, ubicacionId, campana, activo, venceAt: venceAt?.toISOString() ?? null } } })
            return enlace
        }
        const actual = await tx.vozEnlaceGeneral.findUnique({ where: { id } })
        if (!actual) throw new VozClienteError('Enlace inexistente.', 404)
        if (d.version !== actual.version) throw new VozClienteError('El enlace cambió. Volvé a cargarlo.', 409)
        for (const campo of ['codigo', 'origen', 'ubicacionId', 'campana'] as const) {
            if (campo in d && d[campo] !== actual[campo]) throw new VozClienteError('Creá otro enlace para cambiar la atribución.', 409)
        }
        const cambioEstado = activo !== actual.activo
        const motivo = cambioEstado ? texto(d.motivo, 'Motivo', 500) : null
        if (activo && actual.ubicacionId && !await tx.ubicacion.findFirst({
            where: { id: actual.ubicacionId, activo: true, tipo: 'LOCAL' }, select: { id: true },
        })) throw new VozClienteError('La sucursal asociada está inactiva.')
        const enlace = await tx.vozEnlaceGeneral.update({ where: { id, version: actual.version },
            data: { nombre, descripcion, activo, venceAt, version: { increment: 1 } } })
        await tx.vozAuditoria.create({ data: { entidad: 'ENLACE_GENERAL', entidadId: id,
            accion: cambioEstado ? (activo ? 'ACTIVAR' : 'DESACTIVAR') : 'EDITAR', actorId,
            detalle: { motivo, version: enlace.version, antes: { nombre: actual.nombre, descripcion: actual.descripcion, venceAt: actual.venceAt?.toISOString() ?? null },
                despues: { nombre, descripcion, venceAt: venceAt?.toISOString() ?? null } } } })
        return enlace
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export const urlEnlaceGeneral = (codigo: string, base?: string) => urlPublicaVoz('/opinion/e/' + encodeURIComponent(codigo), base)

export function motivosDisponibilidad(enlace: { activo: boolean; venceAt: Date | null; ubicacionId: string | null; ubicacion: { activo: boolean; tipo: string } | null },
    config: { formularioLibreHabilitado: unknown; sucursalesHabilitadas: unknown }, publicado: boolean, url: string | null, ahora = new Date()) {
    const motivos: string[] = []
    if (!enlace.activo) motivos.push('DESACTIVADO')
    if (enlace.venceAt && enlace.venceAt <= ahora) motivos.push('VENCIDO')
    if (config.formularioLibreHabilitado !== true) motivos.push('FORMULARIO_DESHABILITADO')
    if (!publicado) motivos.push('SIN_FORMULARIO_PUBLICADO')
    if (enlace.ubicacionId && (!enlace.ubicacion?.activo || enlace.ubicacion.tipo !== 'LOCAL'
        || !Array.isArray(config.sucursalesHabilitadas) || !config.sucursalesHabilitadas.includes(enlace.ubicacionId))) motivos.push('SUCURSAL_NO_DISPONIBLE')
    if (!url) motivos.push('URL_PUBLICA_INVALIDA')
    return motivos
}
