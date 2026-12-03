import { prisma } from '@/lib/prisma'
import { calcularCapacidadProductiva, validarFiltrosCapacidad, type FiltrosCapacidad } from '@/lib/reportes/capacidad-productiva'
import { normalizarTexto } from '@/lib/google-sheets-caja'
import { calcularReportePedidosFuentes } from '@/lib/reportes/pedidos-online'
import { obtenerReportePedidosConjunto } from './reportes-pedidos-conjunto'

export async function obtenerCapacidadProductiva(filtros: FiltrosCapacidad) {
    const rango = validarFiltrosCapacidad(filtros)
    const [lotes, pedidosResultado, productos, mapeos, variantes] = await Promise.all([
        prisma.lote.findMany({
            where: { fechaProduccion: { gte: rango.inicio, lt: rango.finExclusivo },
                estado: { notIn: ['cancelado', 'en_produccion'] }, ubicacion: { tipo: 'FABRICA' } },
            select: { id: true, fechaProduccion: true, estado: true, unidadesProducidas: true,
                unidadesRechazadas: true, distribucion: true,
                movimientosProducto: { select: { presentacionId: true } },
                ubicacion: { select: { nombre: true, tipo: true } },
                producto: { select: { id: true, nombre: true, codigoInterno: true,
                    planchasPorPaquete: true, presentaciones: { select: { id: true, cantidad: true } } } } },
        }),
        obtenerReportePedidosConjunto({ desde: filtros.desde, hasta: filtros.hasta, todos: true, auditar: true })
            .then(data => ({ data, error: '' })).catch(() => ({ data: null, error: 'No se pudieron leer las hojas de pedidos; el volumen estimado y el consolidado están incompletos.' })),
        prisma.producto.findMany({ select: { nombre: true, codigoInterno: true,
            presentaciones: { select: { cantidad: true } } } }),
        prisma.integracionSheetSucursal.findMany({ where: { activo: true },
            select: { ubicacionClave: true, ubicacion: { select: { nombre: true } } } }),
        prisma.varianteProducto.findMany({ select: { codigo: true, nombre: true } }),
    ])
    const sedes = mapeos.map(m => ({ clave: m.ubicacionClave, nombre: m.ubicacion.nombre }))
    // El valor «Fábrica» del Sheet corresponde a Central en la integración existente.
    const central = await prisma.ubicacion.findFirst({ where: { tipo: 'FABRICA', nombre: { equals: 'Central', mode: 'insensitive' } }, select: { nombre: true } })
    if (central) sedes.push({ clave: normalizarTexto('Fábrica'), nombre: central.nombre })
    const pedidos = pedidosResultado.data ?? { ...calcularReportePedidosFuentes([], { desde: filtros.desde, hasta: filtros.hasta, todos: true, auditar: true }), actualizado: new Date().toISOString() }
    return calcularCapacidadProductiva({ filtros, lotes, pedidos, productos, sedes, variantes,
        actualizado: pedidos.actualizado, errorFuentePedidos: pedidosResultado.error })
}
