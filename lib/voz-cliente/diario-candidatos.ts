import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { VozClienteError } from './reglas'

const selectRegistro = { id: true, fecha: true, areaId: true, error: true, area: { select: { nombre: true } } } as const

async function contextoDiarioOportunidad(id: string, db: Prisma.TransactionClient | typeof prisma) {
    const oportunidad = await db.vozOportunidad.findUnique({
        where: { id },
        select: {
            opiniones: { select: { opinion: { select: { registroErrorId: true } } } },
            errores: { select: { registroId: true } },
            relacionadas: {
                select: {
                    id: true, titulo: true,
                    opiniones: { select: { opinion: { select: { registroErrorId: true } } } },
                    errores: { select: { registroId: true } },
                },
            },
        },
    })
    if (!oportunidad) throw new VozClienteError('Oportunidad inexistente.', 404)
    const vinculadosPropios = new Set(oportunidad.errores.map(x => x.registroId))
    const vinculadosRelacionados = new Set(oportunidad.relacionadas.flatMap(r => r.errores.map(x => x.registroId)))
    const yaVinculados = new Set([...vinculadosPropios, ...vinculadosRelacionados])
    const desdeOpiniones = [...new Set([
        ...oportunidad.opiniones.map(x => x.opinion.registroErrorId),
        ...oportunidad.relacionadas.flatMap(r => r.opiniones.map(x => x.opinion.registroErrorId)),
    ].filter((x): x is string => !!x && !yaVinculados.has(x)))]
    return { yaVinculados, vinculadosPropios, vinculadosRelacionados, desdeOpiniones, relacionadas: oportunidad.relacionadas }
}

export async function registrosDiarioVinculados(id: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
    const ctx = await contextoDiarioOportunidad(id, db)
    if (!ctx.yaVinculados.size) return []
    const registros = await db.registroError.findMany({ where: { id: { in: [...ctx.yaVinculados] } }, orderBy: { createdAt: 'desc' }, select: selectRegistro })
    return registros.map(r => {
        const origenSecundaria = ctx.relacionadas.find(rel => rel.errores.some(e => e.registroId === r.id))
        return { ...r, origen: ctx.vinculadosPropios.has(r.id) ? 'PRINCIPAL' as const : 'RELACIONADA' as const, oportunidadTitulo: origenSecundaria?.titulo ?? null }
    })
}

export async function candidatosDiario(id: string, textoBusqueda = '', db: Prisma.TransactionClient | typeof prisma = prisma) {
    const ctx = await contextoDiarioOportunidad(id, db)
    const q = textoBusqueda.trim().slice(0, 100)
    if (!ctx.desdeOpiniones.length && q.length < 3) return []
    return db.registroError.findMany({
        where: {
            id: { notIn: [...ctx.yaVinculados] },
            OR: [
                ...(ctx.desdeOpiniones.length ? [{ id: { in: ctx.desdeOpiniones } }] : []),
                ...(q.length >= 3 ? [
                    { error: { contains: q, mode: 'insensitive' as const } },
                    { fecha: { contains: q } },
                    { area: { nombre: { contains: q, mode: 'insensitive' as const } } },
                ] : []),
            ],
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: selectRegistro,
    })
}

export async function buscarDuplicadosDiario(id: string, registro: { fecha: string; areaId: string; error: string }, db: Prisma.TransactionClient | typeof prisma = prisma) {
    const ctx = await contextoDiarioOportunidad(id, db)
    const tokens = [...new Set(registro.error.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .split(/[^a-z0-9]+/).filter(t => t.length >= 4))].slice(0, 6)
    const condiciones: Prisma.RegistroErrorWhereInput[] = [
        ...(ctx.desdeOpiniones.length ? [{ id: { in: ctx.desdeOpiniones } }] : []),
        { fecha: registro.fecha, areaId: registro.areaId },
        ...tokens.map(token => ({ areaId: registro.areaId, error: { contains: token, mode: 'insensitive' as const } })),
    ]
    const posibles = await db.registroError.findMany({
        where: { id: { notIn: [...ctx.yaVinculados] }, OR: condiciones },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: selectRegistro,
    })
    return posibles.map(r => ({
        ...r,
        motivoSugerencia: ctx.desdeOpiniones.includes(r.id) ? 'Vinculado a una reseña de esta oportunidad'
            : r.fecha === registro.fecha && r.areaId === registro.areaId ? 'Misma fecha y área'
                : 'Coincidencia de área y palabras clave',
    }))
}
