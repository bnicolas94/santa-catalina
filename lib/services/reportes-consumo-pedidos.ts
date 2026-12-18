import { prisma } from '@/lib/prisma'
import { normalizarTexto } from '@/lib/google-sheets-caja'
import { calcularConsumoPedidos } from '@/lib/reportes/consumo-pedidos'
import { calcularProductMix } from '@/lib/reportes/product-mix'
import { calcularAuditoriaPedidos } from '@/lib/reportes/auditoria-pedidos'
import { obtenerReportePedidosConjunto } from './reportes-pedidos-conjunto'
import { obtenerCostosProduccion } from './reportes-costos-produccion'

export async function obtenerConsumoConsolidado(input: { desde: string; hasta: string; proyectarPendientes?: boolean }) {
    const [mapeos, productos, produccion] = await Promise.all([
        prisma.integracionSheetSucursal.findMany({
            where: { activo: true, ubicacion: { tipo: 'LOCAL' } },
            select: { ubicacionClave: true, ubicacion: { select: { nombre: true } } },
        }),
        cargarProductosReceta(),
        obtenerCostosProduccion(input),
    ])
    const claves = (nombres: string[]) => [...new Set([
        ...nombres,
        ...mapeos.filter(m => nombres.includes(normalizarTexto(m.ubicacion.nombre))).map(m => m.ubicacionClave),
    ])]
    const gutierrez = claves(['local 1', 'local gutierrez', 'gutierrez'])
    const villaElisa = claves(['villa elisa', 'local villa elisa'])
    const ventas = async (ubicaciones: string[], excluirCerradosUbicaciones: string[]) =>
        calcularConsumoPedidos(await obtenerReportePedidosConjunto({
            ...input, ubicaciones, excluirCerradosUbicaciones, todos: true,
        }), productos).porInsumoIdentificado
    const [villa, gut] = await Promise.all([ventas(villaElisa, []), ventas(gutierrez, gutierrez)])
    const filas = new Map<string, { id: string; nombre: string; unidad: string; villaElisa: number; gutierrez: number; fabrica: number }>()
    const fuentes = { villaElisa: villa, gutierrez: gut, fabrica: produccion.porInsumo }
    for (const fuente of ['villaElisa', 'gutierrez', 'fabrica'] as const) {
        for (const { id, nombre, unidad, cantidad } of fuentes[fuente]) {
            const fila = filas.get(id) ?? { id, nombre, unidad, villaElisa: 0, gutierrez: 0, fabrica: 0 }
            fila[fuente] += cantidad
            filas.set(id, fila)
        }
    }
    return [...filas.values()].map(fila => ({
        ...fila, total: fila.villaElisa + fila.gutierrez + fila.fabrica,
    })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-AR'))
}

export async function obtenerConsumoPedidos(input: {
    desde: string; hasta: string; origen?: string; modalidad?: string; ubicacionId?: string; proyectarPendientes?: boolean
}) {
    const [ubicaciones, excluirCerradosUbicaciones, productos] = await Promise.all([
        resolverUbicacionesSheet(input.ubicacionId), resolverUbicacionesLocalesGutierrez(), cargarProductosReceta(),
    ])
    const reporte = await obtenerReportePedidosConjunto({
            desde: input.desde, hasta: input.hasta, origen: input.origen,
            modalidad: input.modalidad, ubicaciones, pagina: 1, todos: true, auditar: true,
            excluirCerradosUbicaciones,
            proyectarPendientes: input.proyectarPendientes,
        })
    const consumo = calcularConsumoPedidos(reporte, productos)
    return {
        ...consumo,
        productMix: calcularProductMix(reporte, productos),
        auditoria: calcularAuditoriaPedidos(reporte, consumo),
        calidad: reporte.calidad,
        porSaborElegido: reporte.porSaborElegido,
        opciones: { origenes: reporte.opciones.origenes, modalidades: reporte.opciones.modalidades },
        actualizado: reporte.actualizado,
        filtros: input,
    }
}

export async function resolverUbicacionesSheet(ubicacionId?: string) {
    let ubicaciones: string[] | undefined
    if (ubicacionId) {
        const [sede, mapeos] = await Promise.all([
            prisma.ubicacion.findUnique({ where: { id: ubicacionId }, select: { nombre: true, tipo: true } }),
            prisma.integracionSheetSucursal.findMany({
                where: { ubicacionId, activo: true }, select: { ubicacionClave: true },
            }),
        ])
        if (!sede) throw new Error('La sede seleccionada no existe.')
        ubicaciones = mapeos.map(m => m.ubicacionClave)
        if (sede.tipo === 'FABRICA' && normalizarTexto(sede.nombre) === 'central') ubicaciones.push('fabrica')
        if (!ubicaciones.length) throw new Error('Esta sede no tiene una ubicación del Sheet vinculada en la integración de Caja.')
    }
    return ubicaciones
}

export async function resolverUbicacionesLocalesGutierrez() {
    const mapeos = await prisma.integracionSheetSucursal.findMany({
        where: { activo: true },
        select: { ubicacionClave: true, ubicacion: { select: { nombre: true, tipo: true } } },
    })
    return mapeos.filter(m => m.ubicacion.tipo === 'LOCAL' &&
        ['local 1', 'local gutierrez'].includes(normalizarTexto(m.ubicacion.nombre)))
        .map(m => m.ubicacionClave)
}

export function cargarProductosReceta() {
    return prisma.producto.findMany({
        select: {
            id: true, nombre: true, codigoInterno: true,
            presentaciones: { select: { id: true, cantidad: true } },
            fichasTecnicas: { select: {
                insumoId: true, cantidadPorUnidad: true, merma: true, tipoConsumo: true, presentacionId: true,
                insumo: { select: { nombre: true, unidadMedida: true, precioUnitario: true } },
            } },
            recetasElegidos: { select: {
                alcance: true, cantidad: true, merma: true, insumoId: true,
                variante: { select: { codigo: true } }, presentacion: { select: { cantidad: true } },
                insumo: { select: { nombre: true, unidadMedida: true, precioUnitario: true } },
            } },
        },
    })
}
