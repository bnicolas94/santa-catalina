import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export type RenglonTransferencia = { insumoId: string; cantidad: number }
export type TransferenciaInput = {
    origenId: string
    destinoId: string
    observaciones: string | null
    renglones: RenglonTransferencia[]
}

export class TransferenciaValidationError extends Error {}

export function leerTransferenciaInput(body: unknown): TransferenciaInput {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TransferenciaValidationError('Transferencia inválida')
    const data = body as Record<string, unknown>
    const origenId = typeof data.origenId === 'string' ? data.origenId.trim() : ''
    const destinoId = typeof data.destinoId === 'string' ? data.destinoId.trim() : ''
    const observaciones = typeof data.observaciones === 'string' ? data.observaciones.trim() : ''
    if (!origenId || !destinoId) throw new TransferenciaValidationError('Elegí las sedes de origen y destino')
    if (origenId === destinoId) throw new TransferenciaValidationError('El origen y el destino deben ser distintos')
    if (observaciones.length > 500) throw new TransferenciaValidationError('Las observaciones superan 500 caracteres')
    if (!Array.isArray(data.renglones) || data.renglones.length < 1 || data.renglones.length > 100) {
        throw new TransferenciaValidationError('Agregá entre 1 y 100 insumos')
    }
    const renglones = data.renglones.map((raw, index) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TransferenciaValidationError(`Renglón ${index + 1} inválido`)
        const item = raw as Record<string, unknown>
        const insumoId = typeof item.insumoId === 'string' ? item.insumoId.trim() : ''
        const cantidad = typeof item.cantidad === 'number' ? item.cantidad : Number.NaN
        if (!insumoId) throw new TransferenciaValidationError(`Elegí el insumo del renglón ${index + 1}`)
        if (!Number.isFinite(cantidad) || cantidad <= 0 || cantidad > 1_000_000_000 || Math.round(cantidad * 1_000_000) !== cantidad * 1_000_000) {
            throw new TransferenciaValidationError(`La cantidad del renglón ${index + 1} debe ser positiva y tener hasta 6 decimales`)
        }
        return { insumoId, cantidad }
    })
    if (new Set(renglones.map(item => item.insumoId)).size !== renglones.length) {
        throw new TransferenciaValidationError('Un insumo no puede aparecer dos veces en la misma transferencia')
    }
    return { origenId, destinoId, observaciones: observaciones || null, renglones }
}

export function cantidadSecundariaTransferida(
    cantidad: number,
    disponible: number,
    secundariaDisponible: number,
): number {
    if (secundariaDisponible <= 0 || disponible <= 0) return 0
    if (cantidad === disponible) return secundariaDisponible
    return Math.min(secundariaDisponible, Math.round((cantidad / disponible) * secundariaDisponible * 1_000_000) / 1_000_000)
}

export async function registrarTransferenciaInsumo(input: TransferenciaInput, registradoPorId: string) {
    return prisma.$transaction(async tx => {
        const sedes = await tx.ubicacion.findMany({
            where: { id: { in: [input.origenId, input.destinoId] }, activo: true },
            select: { id: true, nombre: true },
        })
        if (sedes.length !== 2) throw new TransferenciaValidationError('Una de las sedes no existe o está inactiva')
        const origen = sedes.find(sede => sede.id === input.origenId)!
        const destino = sedes.find(sede => sede.id === input.destinoId)!
        const insumos = await tx.insumo.findMany({
            where: { id: { in: input.renglones.map(item => item.insumoId) }, activo: true },
            select: { id: true, nombre: true, precioUnitario: true, stocks: {
                where: { ubicacionId: input.origenId }, select: { cantidad: true, cantidadSecundaria: true },
            } },
        })
        if (insumos.length !== input.renglones.length) throw new TransferenciaValidationError('Uno o más insumos no existen o están inactivos')
        const porId = new Map(insumos.map(insumo => [insumo.id, insumo]))
        const transferencia = await tx.transferenciaInsumo.create({
            data: { origenId: input.origenId, destinoId: input.destinoId, observaciones: input.observaciones, registradoPorId },
        })
        for (const item of input.renglones) {
            const insumo = porId.get(item.insumoId)!
            const stock = insumo.stocks[0]
            if (!stock || stock.cantidad < item.cantidad) {
                throw new TransferenciaValidationError(`Stock insuficiente de ${insumo.nombre} en ${origen.nombre}. Disponible: ${stock?.cantidad || 0}`)
            }
            const secundaria = cantidadSecundariaTransferida(item.cantidad, stock.cantidad, stock.cantidadSecundaria)
            const salidaStock = await tx.stockInsumo.updateMany({
                where: { insumoId: item.insumoId, ubicacionId: input.origenId, cantidad: { gte: item.cantidad },
                    ...(secundaria > 0 ? { cantidadSecundaria: { gte: secundaria } } : {}) },
                data: { cantidad: { decrement: item.cantidad }, cantidadSecundaria: { decrement: secundaria } },
            })
            if (salidaStock.count !== 1) throw new TransferenciaValidationError(`El stock de ${insumo.nombre} cambió. Actualizá la pantalla y reintentá.`)
            await tx.stockInsumo.upsert({
                where: { insumoId_ubicacionId: { insumoId: item.insumoId, ubicacionId: input.destinoId } },
                create: { insumoId: item.insumoId, ubicacionId: input.destinoId, cantidad: item.cantidad, cantidadSecundaria: secundaria },
                update: { cantidad: { increment: item.cantidad }, cantidadSecundaria: { increment: secundaria } },
            })
            const costoTotal = item.cantidad * insumo.precioUnitario
            const comun = { insumoId: item.insumoId, cantidad: item.cantidad, cantidadSecundaria: secundaria,
                fecha: transferencia.fecha, costoTotal, estadoPago: null,
                observaciones: `Transferencia ${transferencia.id}: ${origen.nombre} → ${destino.nombre}` }
            const salida = await tx.movimientoStock.create({ data: { ...comun, tipo: 'traslado_salida', ubicacionId: origen.id } })
            const entrada = await tx.movimientoStock.create({ data: { ...comun, tipo: 'traslado_entrada', ubicacionId: destino.id } })
            await tx.transferenciaInsumoDetalle.create({ data: {
                transferenciaId: transferencia.id, insumoId: item.insumoId, cantidad: item.cantidad,
                cantidadSecundaria: secundaria, costoUnitario: insumo.precioUnitario,
                movimientoSalidaId: salida.id, movimientoEntradaId: entrada.id,
            } })
        }
        return { id: transferencia.id }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}

export async function listarTransferenciasInsumo(ubicacionId?: string) {
    const [ubicaciones, insumos, transferencias] = await Promise.all([
        prisma.ubicacion.findMany({ where: { activo: true }, select: { id: true, nombre: true, tipo: true }, orderBy: { nombre: 'asc' } }),
        prisma.insumo.findMany({ where: { activo: true }, select: { id: true, nombre: true, unidadMedida: true,
            stocks: { select: { ubicacionId: true, cantidad: true } } }, orderBy: { nombre: 'asc' } }),
        prisma.transferenciaInsumo.findMany({
            where: ubicacionId ? { OR: [{ origenId: ubicacionId }, { destinoId: ubicacionId }] } : undefined,
            orderBy: { fecha: 'desc' }, take: 100,
            select: { id: true, fecha: true, observaciones: true,
                origen: { select: { id: true, nombre: true } }, destino: { select: { id: true, nombre: true } },
                registradoPor: { select: { nombre: true, apellido: true } },
                detalles: { select: { id: true, cantidad: true, cantidadSecundaria: true, costoUnitario: true,
                    insumo: { select: { id: true, nombre: true, unidadMedida: true } } }, orderBy: { insumo: { nombre: 'asc' } } },
            },
        }),
    ])
    return { ubicaciones, insumos, transferencias }
}
