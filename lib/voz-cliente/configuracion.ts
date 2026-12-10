import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { CONFIG_INICIAL } from './inicial'
import { validarConfiguracion, VozClienteError } from './reglas'

export async function obtenerConfiguracionVoz(db: Prisma.TransactionClient | typeof prisma = prisma) {
    const registro = await db.vozConfiguracion.findUnique({ where: { clave: 'general' } })
    return registro ? { ...registro, valor: { ...CONFIG_INICIAL, ...(registro.valor as Record<string, unknown>) } } : { clave: 'general', valor: CONFIG_INICIAL, version: 0, actualizadoPorId: null, updatedAt: null }
}

export async function actualizarConfiguracionVoz(input: unknown, version: number, actorId: string) {
    if (!Number.isSafeInteger(version) || version < 1) throw new VozClienteError('Versión de configuración inválida.')
    const valor = validarConfiguracion(input)
    return prisma.$transaction(async tx => {
        const actual = await tx.vozConfiguracion.findUnique({ where: { clave: 'general' } })
        if (!actual || actual.version !== version) throw new VozClienteError('La configuración cambió. Volvé a cargarla.', 409)
        const cambio = await tx.vozConfiguracion.updateMany({ where: { clave: 'general', version },
            data: { valor, version: { increment: 1 }, actualizadoPorId: actorId } })
        if (!cambio.count) throw new VozClienteError('La configuración cambió. Volvé a cargarla.', 409)
        await tx.vozAuditoria.create({ data: { entidad: 'CONFIGURACION', entidadId: 'general', accion: 'ACTUALIZAR', actorId,
            detalle: { versionAnterior: version, versionNueva: version + 1, antes: actual.valor, despues: valor } } })
        return { ...valor, version: version + 1 }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}
