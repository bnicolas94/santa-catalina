import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export type RenglonTransferencia = { insumoId: string; cantidad: number }
export type TransferenciaInput = {
    numero: string
    lado: "egreso" | "ingreso"
    origenId: string
    destinoId: string
    observaciones: string | null
    renglones: RenglonTransferencia[]
}

export class TransferenciaValidationError extends Error {}

export function leerTransferenciaInput(body: unknown): TransferenciaInput {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TransferenciaValidationError('Transferencia inválida')
    const data = body as Record<string, unknown>
    const numero = typeof data.numero === 'string' ? data.numero.trim().toUpperCase() : ''
    const lado = data.lado
    if (!/^[A-Z0-9][A-Z0-9./-]{0,39}$/.test(numero) || (lado !== 'ingreso' && lado !== 'egreso')) throw new TransferenciaValidationError('Indicá el lado y un número de remito válido')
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
        if (!Number.isFinite(cantidad) || cantidad <= 0 || cantidad > 1_000_000_000 || Number(cantidad.toFixed(6)) !== cantidad) {
            throw new TransferenciaValidationError(`La cantidad del renglón ${index + 1} debe ser positiva y tener hasta 6 decimales`)
        }
        return { insumoId, cantidad }
    })
    if (new Set(renglones.map(item => item.insumoId)).size !== renglones.length) {
        throw new TransferenciaValidationError('Un insumo no puede aparecer dos veces en la misma transferencia')
    }
    return { numero, lado, origenId, destinoId, observaciones: observaciones || null, renglones }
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


type Usuario = { id: string; rol?: string | null }
type Linea = RenglonTransferencia & { nombre: string; unidad: string; secundaria?: number }
type Parte = { numero: string; lado: string; origenId: string; destinoId: string; lineas: Linea[] }

export function cruzar<T extends Parte>(partes: T[]) {
    const grupos = new Map<string, { ingreso?: T; egreso?: T }>()
    for (const parte of partes) {
        const par = grupos.get(parte.numero) ?? {}
        if (parte.lado === 'ingreso') par.ingreso = parte
        else par.egreso = parte
        grupos.set(parte.numero, par)
    }
    return Array.from(grupos, ([numero, { ingreso, egreso }]) => {
        const rutaDistinta = !!(ingreso && egreso && (ingreso.origenId !== egreso.origenId || ingreso.destinoId !== egreso.destinoId))
        const filas = new Map<string, { nombre: string; enviado?: Linea; recibido?: Linea }>()
        for (const item of egreso?.lineas ?? []) filas.set(item.insumoId, { nombre: item.nombre, enviado: item })
        for (const item of ingreso?.lineas ?? []) filas.set(item.insumoId, { ...filas.get(item.insumoId), nombre: item.nombre, recibido: item })
        const detalle = Array.from(filas.values(), fila => ({ ...fila, difiere: fila.enviado?.cantidad !== fila.recibido?.cantidad || fila.enviado?.unidad !== fila.recibido?.unidad || fila.enviado?.secundaria !== fila.recibido?.secundaria }))
        const estado = !ingreso ? 'Falta ingreso' : !egreso ? 'Falta egreso' :
            rutaDistinta || detalle.some(f => f.difiere) ? 'Diferencias' : 'Conciliado'
        return { numero, estado, ingreso, egreso, rutaDistinta, detalle }
    })
}

export function puedeCargar(input: TransferenciaInput, sede: string | null, admin: boolean) {
    return admin || sede === (input.lado === 'egreso' ? input.origenId : input.destinoId)
}

export class SedeIncorrecta extends Error {}

export async function registrarTransferenciaInsumo(input: TransferenciaInput, usuario: Usuario) {
    return prisma.$transaction(async tx => {
        const autor = await tx.empleado.findFirst({ where: { id: usuario.id, activo: true },
            select: { nombre: true, apellido: true, ubicacionId: true } })
        if (!autor || !puedeCargar(input, autor.ubicacionId, usuario.rol === 'ADMIN')) throw new SedeIncorrecta()
        const salida = input.lado === 'egreso'
        const clave = { numero: input.numero, lado: input.lado }
        if (await tx.cargaRemito.findUnique({ where: { numero_lado: clave } })) throw new TransferenciaValidationError('Ese lado del remito ya fue registrado')
        const sedes = await tx.ubicacion.findMany({
            where: { id: { in: [input.origenId, input.destinoId] }, activo: true },
            select: { id: true, nombre: true },
        })
        if (sedes.length !== 2) throw new TransferenciaValidationError('Una de las sedes no existe o está inactiva')
        const origen = sedes.find(sede => sede.id === input.origenId)!
        const destino = sedes.find(sede => sede.id === input.destinoId)!
        const insumos = await tx.insumo.findMany({
            where: { id: { in: input.renglones.map(item => item.insumoId) }, activo: true },
            select: { id: true, nombre: true, precioUnitario: true, unidadMedida: true, factorConversion: true, stocks: {
                where: { ubicacionId: input.origenId }, select: { cantidad: true, cantidadSecundaria: true },
            } },
        })
        if (insumos.length !== input.renglones.length) throw new TransferenciaValidationError('Uno o más insumos no existen o están inactivos')
        const porId = new Map(insumos.map(insumo => [insumo.id, insumo]))
        const otra = await tx.cargaRemito.findUnique({ where: { numero_lado: {
            numero: input.numero, lado: salida ? 'ingreso' : 'egreso',
        } } })
        const anteriores = otra && otra.origenId === origen.id && otra.destinoId === destino.id
            ? otra.lineas as unknown as Linea[] : []
        const lineas = []
        const fecha = new Date()
        for (const item of input.renglones) {
            const insumo = porId.get(item.insumoId)!
            const stock = insumo.stocks[0]
            let secundaria = insumo.factorConversion && insumo.factorConversion > 0 ? Number((item.cantidad / insumo.factorConversion).toFixed(6)) : 0
            const previa = anteriores.find(l => l.insumoId === item.insumoId && l.unidad === insumo.unidadMedida)
            if (!salida && previa && previa.secundaria !== undefined) {
                secundaria = previa.cantidad === item.cantidad ? previa.secundaria : Number((item.cantidad * previa.secundaria / previa.cantidad).toFixed(6))
            } else if (!salida && stock && stock.cantidad >= item.cantidad) {
                secundaria = cantidadSecundariaTransferida(item.cantidad, stock.cantidad, stock.cantidadSecundaria)
            }
            if (salida) {
                if (!stock || stock.cantidad < item.cantidad) throw new TransferenciaValidationError('Stock insuficiente de ' + insumo.nombre)
                secundaria = cantidadSecundariaTransferida(item.cantidad, stock.cantidad, stock.cantidadSecundaria)
                const salidaStock = await tx.stockInsumo.updateMany({
                    where: { insumoId: item.insumoId, ubicacionId: input.origenId, cantidad: { gte: item.cantidad },
                        ...(secundaria > 0 ? { cantidadSecundaria: { gte: secundaria } } : {}) },
                    data: { cantidad: { decrement: item.cantidad }, cantidadSecundaria: { decrement: secundaria } },
                })
                if (salidaStock.count !== 1) throw new TransferenciaValidationError(`El stock de ${insumo.nombre} cambió. Actualizá la pantalla y reintentá.`)
            } else {
                await tx.stockInsumo.upsert({
                    where: { insumoId_ubicacionId: { insumoId: item.insumoId, ubicacionId: input.destinoId } },
                    create: { insumoId: item.insumoId, ubicacionId: input.destinoId, cantidad: item.cantidad, cantidadSecundaria: secundaria },
                    update: { cantidad: { increment: item.cantidad }, cantidadSecundaria: { increment: secundaria } },
                })
            }
            const movimiento = await tx.movimientoStock.create({ data: {
                ...item, fecha, cantidadSecundaria: secundaria, estadoPago: null,
                ubicacionId: salida ? origen.id : destino.id, tipo: salida ? 'traslado_salida' : 'traslado_entrada',
                costoTotal: item.cantidad * insumo.precioUnitario,
                observaciones: 'Remito ' + input.numero + ' · ' + origen.nombre + ' → ' + destino.nombre,
            } })
            lineas.push({ ...item, secundaria, nombre: insumo.nombre, unidad: insumo.unidadMedida, movimientoId: movimiento.id, costoUnitario: insumo.precioUnitario })
        }
        return tx.cargaRemito.create({ data: { ...clave, fecha, origenId: origen.id, destinoId: destino.id,
            autorId: usuario.id, autor: [autor.nombre, autor.apellido].filter(Boolean).join(' '), nota: input.observaciones, lineas },
            select: { id: true } })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 })
}

export async function listarTransferenciasInsumo(usuario: Usuario, ubicacionId?: string, verCostos = false) {
    const [ubicaciones, insumos, transferencias] = await Promise.all([
        prisma.ubicacion.findMany({ where: { activo: true }, select: { id: true, nombre: true, tipo: true }, orderBy: { nombre: 'asc' } }),
        prisma.insumo.findMany({ where: { activo: true }, select: { id: true, nombre: true, unidadMedida: true,
            stocks: { select: { ubicacionId: true, cantidad: true } } }, orderBy: { nombre: 'asc' } }),
        !verCostos ? [] : prisma.transferenciaInsumo.findMany({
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
    const admin = usuario.rol === 'ADMIN'
    const empleado = await prisma.empleado.findFirst({ where: { id: usuario.id, activo: true }, select: { ubicacionId: true } })
    if (!empleado) throw new SedeIncorrecta()
    const sede = empleado.ubicacionId
    const partes = await prisma.cargaRemito.findMany({ orderBy: { fecha: 'desc' } })
    const remitos = cruzar(partes.map(p => ({ ...p, lineas: (p.lineas as unknown as Linea[]).map(({ insumoId, nombre, unidad, cantidad, secundaria }) => ({ insumoId, nombre, unidad, cantidad, secundaria })) })))
        .filter(r => [r.egreso, r.ingreso].some(p => p && (!ubicacionId || [p.origenId,p.destinoId].includes(ubicacionId))
            && (admin || [p.origenId,p.destinoId].includes(sede ?? ''))))
    return { ubicaciones, insumos, transferencias, verCostos, admin, sede, remitos }
}
