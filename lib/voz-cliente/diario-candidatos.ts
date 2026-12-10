import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { VozClienteError } from './reglas'

export async function candidatosDiario(id: string, textoBusqueda = '', db: Prisma.TransactionClient | typeof prisma = prisma) {
    const oportunidad = await db.vozOportunidad.findUnique({ where: { id }, select: { opiniones: { select: { opinion: { select: { registroErrorId: true } } } }, errores: { select: { registroId: true } } } })
    if (!oportunidad) throw new VozClienteError('Oportunidad inexistente.', 404)
    const relacionados = [...new Set([...oportunidad.opiniones.map(x => x.opinion.registroErrorId).filter((x): x is string => !!x), ...oportunidad.errores.map(x => x.registroId)])]
    const q = textoBusqueda.trim().slice(0, 100)
    return db.registroError.findMany({ where: { OR: [{ id: { in: relacionados } }, ...(q.length >= 3 ? [
        { error: { contains: q, mode: 'insensitive' as const } }, { fecha: { contains: q } },
        { area: { nombre: { contains: q, mode: 'insensitive' as const } } },
    ] : [])] }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, fecha: true, error: true, area: { select: { nombre: true } } } })
}
