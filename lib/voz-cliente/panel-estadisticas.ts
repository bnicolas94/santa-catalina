import { Prisma } from '@prisma/client'
import { diaArgentinaSheet } from '@/lib/google-sheets-caja'
import { prisma } from '@/lib/prisma'
import { type FiltrosVoz, whereVoz } from './panel-filtros'

export const selectEstadisticas = {
    id: true, createdAt: true, calificacion: true, recompra: true, revisadaAt: true, riesgoAlimentario: true,
    ubicacionId: true, modalidad: true, prioridad: true,
    formulario: { select: { numero: true } },
    ubicacion: { select: { nombre: true } }, pedidoExterno: { select: { ubicacionTexto: true } },
    caso: { select: { estado: true, responsableId: true, createdAt: true, resueltaAt: true, seguimientoAt: true } },
    respuestas: { select: { valor: true, pregunta: { select: { codigo: true, texto: true, tipo: true } } } },
    categorias: { select: { categoria: { select: { id: true, nombre: true, codigo: true, padreId: true } } } },
} as const satisfies Prisma.VozOpinionSelect
export type OpinionEstadistica = Prisma.VozOpinionGetPayload<{ select: typeof selectEstadisticas }>

const porcentaje = (n: number, d: number) => d ? Math.round(n * 1000 / d) / 10 : null
const promedio = (n: number, d: number) => d ? Math.round(n * 100 / d) / 100 : null
const esProblema = (o: OpinionEstadistica) => o.categorias.some(c => c.categoria.codigo !== 'ninguno')
const grupo = (o: OpinionEstadistica, por: 'dia' | 'semana' | 'mes') => {
    const fecha = diaArgentinaSheet(o.createdAt)!
    if (por === 'mes') return fecha.slice(0, 7)
    if (por === 'semana') {
        const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay()
        return new Date(Date.parse(`${fecha}T12:00:00Z`) - ((dia + 6) % 7) * 86400000).toISOString().slice(0, 10)
    }
    return fecha
}

export function resumirOpiniones(opiniones: OpinionEstadistica[]) {
    const total = opiniones.length, suma = opiniones.reduce((n, o) => n + o.calificacion, 0)
    const satisfechos = opiniones.filter(o => o.calificacion >= 4).length
    const insatisfechos = opiniones.filter(o => o.calificacion <= 2).length
    const neutrales = opiniones.filter(o => o.calificacion === 3).length
    const recompra = opiniones.filter(o => ['SI', 'TAL_VEZ', 'NO'].includes(o.recompra ?? ''))
    const casos = opiniones.filter(o => o.caso), resueltos = casos.filter(o => o.caso?.estado === 'RESUELTA')
    const tiempos = resueltos.filter(o => o.caso?.resueltaAt).map(o => (o.caso!.resueltaAt!.getTime() - o.caso!.createdAt.getTime()) / 3600000)
    return {
        total, promedio: promedio(suma, total), satisfechos: { valor: porcentaje(satisfechos, total), n: total },
        insatisfechos: { valor: porcentaje(insatisfechos, total), n: total }, neutrales: { valor: porcentaje(neutrales, total), n: total },
        recompra: { valor: porcentaje(recompra.filter(o => o.recompra === 'SI').length, recompra.length), n: recompra.length },
        pendientesRevision: opiniones.filter(o => !o.revisadaAt).length,
        casosPendientes: casos.filter(o => o.caso?.estado !== 'RESUELTA' && o.caso?.estado !== 'CERRADA_SIN_INTERVENCION').length,
        casosResueltos: { valor: porcentaje(resueltos.length, casos.length), n: casos.length },
        horasResolucion: { valor: promedio(tiempos.reduce((a, b) => a + b, 0), tiempos.length), n: tiempos.length },
    }
}

export function calcularEstadisticas(actual: OpinionEstadistica[], anterior: OpinionEstadistica[], agrupacion: 'dia' | 'semana' | 'mes', nombresSucursales: string[] = []) {
    const kpis = resumirOpiniones(actual), previos = resumirOpiniones(anterior)
    const distribucion = [5, 4, 3, 2, 1].map(estrellas => ({ estrellas, cantidad: actual.filter(o => o.calificacion === estrellas).length,
        porcentaje: porcentaje(actual.filter(o => o.calificacion === estrellas).length, actual.length) }))
    const grupos = new Map<string, OpinionEstadistica[]>()
    for (const o of actual) { const k = grupo(o, agrupacion); const lista = grupos.get(k) ?? []; lista.push(o); grupos.set(k, lista) }
    const evolucion = [...grupos].sort(([a], [b]) => a.localeCompare(b)).map(([fecha, lista]) => ({ fecha,
        cantidad: lista.length, promedio: resumirOpiniones(lista).promedio, satisfaccion: resumirOpiniones(lista).satisfechos.valor }))
    const aspectosMap = new Map<string, { codigo: string; version: number; texto: string; valores: number[] }>()
    const agregarAspectos = (lista: OpinionEstadistica[], mapa: typeof aspectosMap) => {
        for (const o of lista) for (const r of o.respuestas) {
            if (r.pregunta.tipo !== 'ASPECTO' || typeof r.valor !== 'number' || r.valor < 1 || r.valor > 5) continue
            const k = `${o.formulario.numero}:${r.pregunta.codigo}`,
                item = mapa.get(k) ?? { codigo: r.pregunta.codigo, version: o.formulario.numero, texto: r.pregunta.texto, valores: [] }
            item.valores.push(r.valor); mapa.set(k, item)
        }
    }
    agregarAspectos(actual, aspectosMap)
    const aspectosPrevios = new Map<string, { codigo: string; version: number; texto: string; valores: number[] }>(); agregarAspectos(anterior, aspectosPrevios)
    const aspectos = [...aspectosMap].map(([clave, item]) => {
        const previo = aspectosPrevios.get(clave)?.valores ?? []
        const actualPromedio = promedio(item.valores.reduce((a, b) => a + b, 0), item.valores.length)
        const previoPromedio = promedio(previo.reduce((a, b) => a + b, 0), previo.length)
        return { codigo: item.codigo, version: item.version, texto: item.texto, promedio: actualPromedio, n: item.valores.length,
            satisfaccion: porcentaje(item.valores.filter(n => n >= 4).length, item.valores.length),
            variacion: previoPromedio === null || actualPromedio === null ? null : Math.round((actualPromedio - previoPromedio) * 100) / 100 }
    }).sort((a, b) => (a.promedio ?? 0) - (b.promedio ?? 0))
    const sucursalMap = new Map<string, OpinionEstadistica[]>()
    for (const o of actual) { const k = o.ubicacion?.nombre ?? 'Sucursal no identificada'; const lista = sucursalMap.get(k) ?? []; lista.push(o); sucursalMap.set(k, lista) }
    for (const nombre of nombresSucursales) if (!sucursalMap.has(nombre)) sucursalMap.set(nombre, [])
    if (!sucursalMap.has('Sucursal no identificada')) sucursalMap.set('Sucursal no identificada', [])
    const sucursales = [...sucursalMap].map(([nombre, lista]) => ({ nombre, ...resumirOpiniones(lista), problemas: motivos(lista).slice(0, 3).map(m => m.nombre) }))
    const modalidadMap = new Map<string, OpinionEstadistica[]>()
    for (const o of actual) { const k = o.modalidad ?? 'Sin identificar'; const lista = modalidadMap.get(k) ?? []; lista.push(o); modalidadMap.set(k, lista) }
    for (const nombre of ['DELIVERY', 'RETIRO']) if (!modalidadMap.has(nombre)) modalidadMap.set(nombre, [])
    const modalidades = [...modalidadMap].map(([nombre, lista]) => ({ nombre, ...resumirOpiniones(lista),
        inconvenientes: { valor: porcentaje(lista.filter(esProblema).length, lista.length), n: lista.length },
        aspectos: aspectosDe(lista, ['puntualidad', 'exactitud']) }))
    const validasRecompra = actual.filter(o => ['SI', 'TAL_VEZ', 'NO'].includes(o.recompra ?? ''))
    return { kpis, previos, evolucion, distribucion, aspectos, sucursales, modalidades,
        motivos: motivos(actual), reseñasConInconvenientes: actual.filter(esProblema).length,
        recompra: ['SI', 'TAL_VEZ', 'NO'].map(respuesta => ({ respuesta, cantidad: validasRecompra.filter(o => o.recompra === respuesta).length,
            porcentaje: porcentaje(validasRecompra.filter(o => o.recompra === respuesta).length, validasRecompra.length), n: validasRecompra.length })) }
}

function aspectosDe(lista: OpinionEstadistica[], codigos: string[]) {
    return codigos.map(codigo => { const valores = lista.flatMap(o => o.respuestas.filter(r => r.pregunta.codigo === codigo && typeof r.valor === 'number').map(r => Number(r.valor)))
        return { codigo, promedio: promedio(valores.reduce((a, b) => a + b, 0), valores.length), n: valores.length } })
}

function motivos(lista: OpinionEstadistica[]) {
    const mapa = new Map<string, { id: string; nombre: string; cantidad: number; sucursales: Map<string, number> }>()
    for (const o of lista) for (const { categoria: c } of o.categorias) {
        if (c.codigo === 'ninguno') continue
        const item = mapa.get(c.codigo) ?? { id: c.codigo, nombre: c.nombre, cantidad: 0, sucursales: new Map<string, number>() }
        item.cantidad++
        const sede = o.ubicacion?.nombre
        if (sede) item.sucursales.set(sede, (item.sucursales.get(sede) ?? 0) + 1)
        mapa.set(c.codigo, item)
    }
    const menciones = [...mapa.values()].reduce((n, m) => n + m.cantidad, 0), conProblema = lista.filter(esProblema).length
    let acumulado = 0
    return [...mapa.values()].sort((a, b) => b.cantidad - a.cantidad).map(item => { acumulado += item.cantidad
        return { id: item.id, nombre: item.nombre, cantidad: item.cantidad, porcentajeReseñas: porcentaje(item.cantidad, conProblema),
            acumulado: porcentaje(acumulado, menciones), sucursal: [...item.sucursales].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null } })
}

export async function obtenerEstadisticas(f: FiltrosVoz, agrupacion: 'dia' | 'semana' | 'mes') {
    const [actual, anterior, sedes] = await Promise.all([
        prisma.vozOpinion.findMany({ where: whereVoz(f), select: selectEstadisticas }),
        prisma.vozOpinion.findMany({ where: whereVoz(f, true), select: selectEstadisticas }),
        prisma.ubicacion.findMany({ where: { activo: true, tipo: 'LOCAL', ...(f.sucursal && f.sucursal !== 'sin_identificar' ? { id: f.sucursal } : {}) }, select: { nombre: true } }),
    ])
    return { ...calcularEstadisticas(actual, anterior, agrupacion, f.sucursal === 'sin_identificar' ? [] : sedes.map(s => s.nombre)),
        periodo: { desde: f.desde, hasta: f.hasta, parcial: f.parcial, diasComparados: f.diasComparados,
            diasPrevios: f.diasPrevios, comparacionEquivalente: f.comparacionEquivalente,
            anteriorDesde: f.anteriorDesde, anteriorHasta: f.anteriorHasta } }
}
