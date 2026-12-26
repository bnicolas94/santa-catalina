import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { tieneAccesoCaja, type UsuarioCajas } from '@/lib/caja/catalogo'
import { autorizadas } from '@/lib/supervision'
import { desgloseBorradorVisible } from '@/lib/supervision-borradores'
import type { AccessToken } from '@/lib/access-control'

type Usuario = AccessToken & UsuarioCajas

async function consultar(id: string, usuario: Usuario, pagina: { skip: number; take: number }) {
    const cajas = ['cajas', 'movimientos'].includes(id) ? (await prisma.saldoCaja.findMany({
        select: { tipo: true, activo: true, ubicacionId: true, ubicacion: { select: { activo: true } } },
    })).filter(c => usuario.supervision?.todos || tieneAccesoCaja(usuario, c, false)).map(c => c.tipo) : []
    switch (id) {
        case 'insumos': return (await prisma.stockInsumo.findMany({
            ...pagina, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
            select: {insumo: {select: {nombre: true, unidadMedida: true}}, ubicacion: {select: {nombre: true}}, cantidad: true},
        })).map(r => ({ 'Insumo': r.insumo?.nombre, 'Sede': r.ubicacion?.nombre, 'Cantidad': r.cantidad, 'Insumo.unidad medida': r.insumo?.unidadMedida }))
        case 'productos': return (await prisma.stockProducto.findMany({
            ...pagina, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
            select: {producto: {select: {nombre: true}}, ubicacion: {select: {nombre: true}}, cantidad: true},
        })).map(r => ({ 'Producto': r.producto?.nombre, 'Sede': r.ubicacion?.nombre, 'Cantidad': r.cantidad }))
        case 'transferencias': return (await prisma.transferenciaInsumoDetalle.findMany({
            ...pagina, orderBy: [{ transferencia: { fecha: 'desc' } }, { id: 'desc' }],
            select: {transferencia: {select: {fecha: true, origen: {select: {nombre: true}}, destino: {select: {nombre: true}}}}, insumo: {select: {nombre: true}}, cantidad: true},
        })).map(r => ({ 'Fecha': r.transferencia?.fecha, 'Origen': r.transferencia?.origen?.nombre, 'Destino': r.transferencia?.destino?.nombre, 'Insumo': r.insumo?.nombre, 'Cantidad': r.cantidad }))
        case 'compras': return (await prisma.compra.findMany({
            ...pagina, orderBy: [{ fechaMovimiento: 'desc' }, { id: 'desc' }],
            select: {fechaMovimiento: true, proveedor: {select: {nombre: true}}, numeroFactura: true, costoTotal: true, montoPagado: true, estadoPago: true},
        })).map(r => ({ 'Fecha movimiento': r.fechaMovimiento, 'Proveedor': r.proveedor?.nombre, 'Nº de factura': r.numeroFactura, 'Costo total': r.costoTotal, 'Monto pagado': r.montoPagado, 'Estado pago': r.estadoPago }))
        case 'proveedores': return (await prisma.proveedor.findMany({
            ...pagina, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {nombre: true, categoria: true, activo: true},
        })).map(r => ({ 'Nombre': r.nombre, 'Categoría': r.categoria, 'Activo': r.activo }))
        case 'cajas': return (await prisma.saldoCaja.findMany({
            ...pagina, where: { tipo: { in: cajas } }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
            select: {nombre: true, tipo: true, saldo: true, updatedAt: true},
        })).map(r => ({ 'Nombre': r.nombre, 'Tipo': r.tipo, 'Saldo': r.saldo, 'Actualizado': r.updatedAt }))
        case 'movimientos': return (await prisma.movimientoCaja.findMany({
            ...pagina, where: { cajaOrigen: { in: cajas } }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
            select: {fecha: true, cajaOrigen: true, tipo: true, concepto: true, monto: true, estado: true},
        })).map(r => ({ 'Fecha': r.fecha, 'Caja origen': r.cajaOrigen, 'Tipo': r.tipo, 'Concepto': r.concepto, 'Monto': r.monto, 'Estado': r.estado }))
        case 'costos': return (await prisma.producto.findMany({
            ...pagina, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
            select: {nombre: true, costoUnitario: true, activo: true},
        })).map(r => ({ 'Nombre': r.nombre, 'Costo unitario': r.costoUnitario, 'Activo': r.activo }))
        case 'gastos': return (await prisma.gastoOperativo.findMany({
            ...pagina, orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
            select: {fecha: true, ubicacion: {select: {nombre: true}}, monto: true, recurrente: true},
        })).map(r => ({ 'Fecha': r.fecha, 'Sede': r.ubicacion?.nombre, 'Monto': r.monto, 'Recurrente': r.recurrente }))
        case 'pedidos': return (await prisma.pedido.findMany({
            ...pagina, orderBy: [{ fechaEntrega: 'desc' }, { id: 'desc' }],
            select: {fechaEntrega: true, cliente: {select: {nombreComercial: true}}, estado: true, totalUnidades: true, totalImporte: true},
        })).map(r => ({ 'Fecha entrega': r.fechaEntrega, 'Cliente comercial': r.cliente?.nombreComercial, 'Estado': r.estado, 'Total unidades': r.totalUnidades, 'Total importe': r.totalImporte }))
        case 'clientes': return (await prisma.cliente.findMany({
            ...pagina, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {nombreComercial: true, zona: true, segmento: true, activo: true},
        })).map(r => ({ 'Nombre comercial': r.nombreComercial, 'Zona': r.zona, 'Segmento': r.segmento, 'Activo': r.activo }))
        case 'rutas': return (await prisma.ruta.findMany({
            ...pagina, orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
            select: {fecha: true, zona: true, turno: true, kmRecorridos: true},
        })).map(r => ({ 'Fecha': r.fecha, 'Zona': r.zona, 'Turno': r.turno, 'Km recorridos': r.kmRecorridos }))
        case 'flota': return (await prisma.vehiculo.findMany({
            ...pagina, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
            select: {patente: true, marca: true, modelo: true, kmActual: true, estado: true},
        })).map(r => ({ 'Patente': r.patente, 'Marca': r.marca, 'Modelo': r.modelo, 'Km actual': r.kmActual, 'Estado': r.estado }))
        case 'lotes': return (await prisma.lote.findMany({
            ...pagina, orderBy: [{ fechaProduccion: 'desc' }, { id: 'desc' }],
            select: {fechaProduccion: true, producto: {select: {nombre: true}}, unidadesPlanificadas: true, unidadesProducidas: true, unidadesRechazadas: true, estado: true},
        })).map(r => ({ 'Fecha de producción': r.fechaProduccion, 'Producto': r.producto?.nombre, 'Unidades planificadas': r.unidadesPlanificadas, 'Unidades producidas': r.unidadesProducidas, 'Unidades rechazadas': r.unidadesRechazadas, 'Estado': r.estado }))
        case 'ventas': return (await prisma.pedido.groupBy({
            by: ['estado'], _count: true, _sum: { totalImporte: true }, orderBy: { estado: 'asc' }, ...pagina,
        })).map(r => ({ Estado: r.estado, Pedidos: r._count, Importe: r._sum.totalImporte }))
        case 'empleados': return (await prisma.empleado.findMany({
            ...pagina, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {apellido: true, nombre: true, rol: true, activo: true},
        })).map(r => ({ 'Apellido': r.apellido, 'Nombre': r.nombre, 'Rol': r.rol, 'Activo': r.activo }))
        case 'asistencia': return (await prisma.fichadaEmpleado.findMany({
            ...pagina, orderBy: [{ fechaHora: 'desc' }, { id: 'desc' }],
            select: {fechaHora: true, empleado: {select: {apellido: true, nombre: true}}, tipo: true},
        })).map(r => ({ 'Fecha y hora': r.fechaHora, 'Apellido': r.empleado?.apellido, 'Empleado': r.empleado?.nombre, 'Tipo': r.tipo }))
        case 'liquidaciones': return (await prisma.liquidacionSueldo.findMany({
            ...pagina, orderBy: [{ fechaGeneracion: 'desc' }, { id: 'desc' }],
            select: {periodo: true, empleado: {select: {apellido: true, nombre: true}}, totalNeto: true, estado: true},
        })).map(r => ({ 'Periodo': r.periodo, 'Apellido': r.empleado?.apellido, 'Empleado': r.empleado?.nombre, 'Total neto': r.totalNeto, 'Estado': r.estado }))
        case 'borradores': return (await prisma.liquidacionSueldo.findMany({
            ...pagina, where: { estado: 'borrador' },
            orderBy: [{ fechaGeneracion: 'desc' }, { id: 'desc' }],
            select: {
                periodo: true, empleadoId: true, empleado: {select: {apellido: true, nombre: true}}, estado: true,
                totalNeto: true, sueldoProporcional: true, horasNormales: true, montoHorasNormales: true,
                horasExtras: true, montoHorasExtras: true, horasFeriado: true, montoHorasFeriado: true,
                ajusteHorasExtras: true, descuentosPrestamos: true, desglose: true,
                items: {select: {concepto: {select: {nombre: true}}, montoCalculado: true}, orderBy: {id: 'asc'}},
            },
        })).map(r => ({
            'Periodo': r.periodo, 'Apellido': r.empleado?.apellido, 'Empleado': r.empleado?.nombre,
            'ID empleado': r.empleadoId, 'Total neto': r.totalNeto, 'Estado': r.estado,
            'Desglose diario guardado': desgloseBorradorVisible(r.desglose),
            'Haberes y descuentos': [
                'Sueldo proporcional: $' + r.sueldoProporcional,
                'Horas normales: ' + r.horasNormales + ' ($' + r.montoHorasNormales + ')',
                'Horas extras: ' + r.horasExtras + ' ($' + r.montoHorasExtras + ')',
                'Horas feriado: ' + r.horasFeriado + ' ($' + r.montoHorasFeriado + ')',
                'Ajuste horas extras: ' + r.ajusteHorasExtras,
                'Descuentos préstamos: $' + r.descuentosPrestamos,
            ].join('\n'),
            'Conceptos registrados': r.items.length ? r.items.map(i => i.concepto.nombre + ': $' + i.montoCalculado).join('\n') : 'Sin conceptos adicionales',
        }))
        case 'prestamos': return (await prisma.prestamoEmpleado.findMany({
            ...pagina, orderBy: [{ fechaSolicitud: 'desc' }, { id: 'desc' }],
            select: {fechaSolicitud: true, empleado: {select: {apellido: true, nombre: true}}, montoTotal: true, estado: true},
        })).map(r => ({ 'Fecha solicitud': r.fechaSolicitud, 'Apellido': r.empleado?.apellido, 'Empleado': r.empleado?.nombre, 'Monto total': r.montoTotal, 'Estado': r.estado }))
        case 'sanciones': return (await prisma.sancion.findMany({
            ...pagina, orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
            select: {fecha: true, empleado: {select: {apellido: true, nombre: true}}, tipo: true},
        })).map(r => ({ 'Fecha': r.fecha, 'Apellido': r.empleado?.apellido, 'Empleado': r.empleado?.nombre, 'Tipo': r.tipo }))
        case 'seleccion': return (await prisma.candidatoEvaluacion.findMany({
            ...pagina, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {apellido: true, nombre: true, createdAt: true, archivadoAt: true},
        })).map(r => ({ 'Apellido': r.apellido, 'Nombre': r.nombre, 'Registro': r.createdAt, 'Archivado': r.archivadoAt }))
        case 'diario': return (await prisma.registroError.findMany({
            ...pagina, orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
            select: {fecha: true, area: {select: {nombre: true}}, responsable: true, solucionado: true},
        })).map(r => ({ 'Fecha': r.fecha, 'Area': r.area?.nombre, 'Responsable': r.responsable, 'Solucionado': r.solucionado }))
        case 'voz': return (await prisma.vozOpinion.findMany({
            ...pagina, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {createdAt: true, ubicacion: {select: {nombre: true}}, modalidad: true, calificacion: true, prioridad: true},
        })).map(r => ({ 'Registro': r.createdAt, 'Sede': r.ubicacion?.nombre, 'Modalidad': r.modalidad, 'Calificación': r.calificacion, 'Prioridad': r.prioridad }))
        case 'sedes': return (await prisma.ubicacion.findMany({
            ...pagina, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {nombre: true, tipo: true, activo: true},
        })).map(r => ({ 'Nombre': r.nombre, 'Tipo': r.tipo, 'Activo': r.activo }))
        case 'roles': return (await prisma.rolEmpleado.findMany({
            ...pagina, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {nombre: true, cicloPago: true},
        })).map(r => ({ 'Nombre': r.nombre, 'Ciclo pago': r.cicloPago }))
        default: return []
    }
}

const fecha = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })
function texto(v: unknown) {
    if (v instanceof Date) return fecha.format(v)
    if (typeof v === 'boolean') return v ? 'Sí' : 'No'
    return String(v ?? '')
}

export async function GET(req: Request) {
    const usuario = (await getServerSession(authOptions))?.user as Usuario | undefined
    const params = new URL(req.url).searchParams
    const id = params.get('vista')
    const csv = params.has('csv')
    if (!usuario?.id) return Response.json({}, { status: 401 })
    if (!id || !autorizadas(usuario).some(v => v.id === id) || (csv && !usuario.supervision?.exportar)) {
        return Response.json({}, { status: 403 })
    }
    const pagina = Number(params.get('pagina'))
    if (!Number.isInteger(pagina) || pagina < 0 || pagina > 100000) return Response.json({}, { status: 400 })
    const registros = await consultar(id, usuario, { take: 51, skip: pagina * 50 })
    const columnas = Object.keys(registros[0] ?? {})
    const filas = registros.slice(0, 50).map(r => Object.values(r).map(texto))
    const headers = { 'Cache-Control': 'private, no-store' }
    if (!csv) return Response.json({ columnas, filas, mas: registros.length > 50 }, { headers })
    const contenido = [columnas, ...filas].map(f => f.map(c =>
        '"' + (/^\s*[=+@-]/.test(c) ? "'" : '') + c.replaceAll('"', '""') + '"'
    ).join(';')).join('\r\n')
    return new Response('\uFEFF' + contenido, { headers: {
        ...headers, 'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="' + id + '-' + (pagina + 1) + '.csv"',
    } })
}
