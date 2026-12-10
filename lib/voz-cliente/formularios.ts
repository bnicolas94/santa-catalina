import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { objeto, texto, VozClienteError } from './reglas'

type Pregunta = { codigo: string; texto: string; tipo: string; orden: number; obligatoria: boolean; activa: boolean; opciones?: Prisma.InputJsonValue; condiciones?: Prisma.InputJsonValue }
type Categoria = { codigo: string; nombre: string; orden: number; padreCodigo: string | null; activa: boolean }
const preguntasFijas = {
    general: ['ESTRELLAS', true], mejoras: ['MULTIPLE', false], motivo_disconformidad: ['TEXTO', false],
    comentario: ['TEXTO', false], recompra: ['OPCION', true], contacto: ['CONTACTO', false],
} as const
const opcionesAspecto = ['1', '2', '3', '4', '5', 'NO_APLICA']
const opcionesRecompra = ['SI', 'TAL_VEZ', 'NO']

export function validarFormulario(input: unknown): { preguntas: Pregunta[]; categorias: Categoria[] } {
    const data = objeto(input)
    if (!Array.isArray(data.preguntas) || data.preguntas.length < 1 || data.preguntas.length > 50) throw new VozClienteError('El formulario debe tener entre 1 y 50 preguntas.')
    if (!Array.isArray(data.categorias) || data.categorias.length > 100) throw new VozClienteError('La lista de categorías es inválida.')
    const codigo = (v: unknown) => {
        const c = texto(v, 'Código', 80)
        if (!/^[a-z][a-z0-9_]*$/.test(c)) throw new VozClienteError('Código inválido.')
        return c
    }
    const preguntas = data.preguntas.map((valor, i) => {
        const p = objeto(valor)
        const tipo = texto(p.tipo, 'Tipo', 40)
        const clave = codigo(p.codigo)
        const fija = preguntasFijas[clave as keyof typeof preguntasFijas]
        if (fija ? tipo !== fija[0] : tipo !== 'ASPECTO') throw new VozClienteError(`La pregunta ${clave} no está soportada por el formulario público.`)
        if (typeof p.obligatoria !== 'boolean' || typeof p.activa !== 'boolean') throw new VozClienteError('Estado de pregunta inválido.')
        if (fija ? !p.activa || p.obligatoria !== fija[1] : p.obligatoria) throw new VozClienteError(`Estado u obligatoriedad incompatible en ${clave}.`)
        const opcionesEsperadas = tipo === 'ASPECTO' ? opcionesAspecto : clave === 'recompra' ? opcionesRecompra : null
        if (p.opciones != null && (!opcionesEsperadas || !Array.isArray(p.opciones) || JSON.stringify(p.opciones) !== JSON.stringify(opcionesEsperadas))) throw new VozClienteError(`Opciones incompatibles en ${clave}.`)
        if (p.condiciones != null && (clave !== 'motivo_disconformidad' || typeof p.condiciones !== 'object' || Array.isArray(p.condiciones) ||
            Object.keys(p.condiciones).length !== 1 || !Number.isInteger((p.condiciones as Record<string, unknown>).maxCalificacion) ||
            Number((p.condiciones as Record<string, unknown>).maxCalificacion) < 1 || Number((p.condiciones as Record<string, unknown>).maxCalificacion) > 5)) {
            throw new VozClienteError(`Condiciones incompatibles en ${clave}.`)
        }
        return { codigo: clave, texto: texto(p.texto, 'Pregunta', 500), tipo, orden: i + 1,
            obligatoria: p.obligatoria, activa: p.activa, ...(p.opciones != null ? { opciones: p.opciones as Prisma.InputJsonValue } : {}),
            ...(p.condiciones != null ? { condiciones: p.condiciones as Prisma.InputJsonValue } : {}) }
    })
    const categorias = data.categorias.map((valor, i) => {
        const c = objeto(valor)
        if (typeof c.activa !== 'boolean') throw new VozClienteError('Estado de categoría inválido.')
        return { codigo: codigo(c.codigo), nombre: texto(c.nombre, 'Categoría', 150), orden: i + 1,
            padreCodigo: c.padreCodigo == null ? null : codigo(c.padreCodigo), activa: c.activa }
    })
    if (new Set(preguntas.map(p => p.codigo)).size !== preguntas.length || new Set(categorias.map(c => c.codigo)).size !== categorias.length) throw new VozClienteError('Hay códigos repetidos.')
    const categoriasPorCodigo = new Map(categorias.map(c => [c.codigo, c]))
    for (const c of categorias) {
        if (c.padreCodigo && (!categoriasPorCodigo.has(c.padreCodigo) || categoriasPorCodigo.get(c.padreCodigo)?.padreCodigo)) throw new VozClienteError('La subcategoría debe pertenecer a una categoría principal.')
    }
    if (Object.keys(preguntasFijas).some(clave => !preguntas.some(p => p.codigo === clave))) throw new VozClienteError('Faltan preguntas requeridas por el formulario público.')
    if (categorias.some(c => c.activa && c.padreCodigo && !categoriasPorCodigo.get(c.padreCodigo)?.activa)) throw new VozClienteError('Una categoría activa depende de una categoría deshabilitada.')
    return { preguntas, categorias }
}

export async function formularioVigente() {
    return prisma.vozFormularioVersion.findFirst({ where: { publicadaAt: { not: null } }, orderBy: { numero: 'desc' },
        include: { preguntas: { orderBy: { orden: 'asc' } }, categorias: { orderBy: { orden: 'asc' } } } })
}

export async function publicarFormulario(input: unknown, actorId: string) {
    const datos = validarFormulario(input)
    return prisma.$transaction(async tx => {
        const ultimo = await tx.vozFormularioVersion.findFirst({ orderBy: { numero: 'desc' }, select: { numero: true } })
        const formulario = await tx.vozFormularioVersion.create({ data: { numero: (ultimo?.numero ?? 0) + 1, creadaPorId: actorId, publicadaAt: new Date() } })
        await tx.vozPregunta.createMany({ data: datos.preguntas.map(p => ({ ...p, formularioId: formulario.id })) })
        const ids = new Map<string, string>()
        for (const c of datos.categorias.filter(c => !c.padreCodigo)) {
            const creada = await tx.vozCategoria.create({ data: { formularioId: formulario.id, codigo: c.codigo, nombre: c.nombre, orden: c.orden, activa: c.activa } })
            ids.set(c.codigo, creada.id)
        }
        for (const c of datos.categorias.filter(c => c.padreCodigo)) {
            await tx.vozCategoria.create({ data: { formularioId: formulario.id, codigo: c.codigo, nombre: c.nombre, orden: c.orden, activa: c.activa, padreId: ids.get(c.padreCodigo!)! } })
        }
        await tx.vozAuditoria.create({ data: { entidad: 'FORMULARIO', entidadId: formulario.id, accion: 'PUBLICAR', actorId, detalle: { numero: formulario.numero, preguntas: datos.preguntas.length, categorias: datos.categorias.length } } })
        return formulario
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}
