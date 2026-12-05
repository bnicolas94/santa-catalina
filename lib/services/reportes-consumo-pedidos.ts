import { prisma } from '@/lib/prisma'
import { normalizarTexto } from '@/lib/google-sheets-caja'
import { calcularConsumoPedidos } from '@/lib/reportes/consumo-pedidos'
import { calcularProductMix } from '@/lib/reportes/product-mix'
import { calcularAuditoriaPedidos } from '@/lib/reportes/auditoria-pedidos'
import { obtenerReportePedidosConjunto } from './reportes-pedidos-conjunto'

export async function obtenerConsumoPedidos(input: {
    desde: string; hasta: string; origen?: string; modalidad?: string; ubicacionId?: string
}) {
    const [ubicaciones, excluirCerradosUbicaciones, productos] = await Promise.all([
        resolverUbicacionesSheet(input.ubicacionId), resolverUbicacionesLocalesGutierrez(), cargarProductosReceta(),
    ])
    const reporte = await obtenerReportePedidosConjunto({
            desde: input.desde, hasta: input.hasta, origen: input.origen,
            modalidad: input.modalidad, ubicaciones, pagina: 1, todos: true, auditar: true,
            excluirCerradosUbicaciones,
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
