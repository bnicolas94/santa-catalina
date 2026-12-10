import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { autorizarVozAlguno, errorVoz } from '@/lib/voz-cliente/api'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    const auth = await autorizarVozAlguno(['permisoVozVer', 'permisoVozCasos'])
    if (auth.rechazo) return auth.rechazo
    try {
        const { id } = await params
        const opinion = await prisma.vozOpinion.findUnique({ where: { id }, select: {
            id: true, tipo: true, createdAt: true, calificacion: true, recompra: true, comentario: true,
            modalidad: true, prioridad: true, riesgoAlimentario: true, revisadaAt: true,
            deseaContacto: true, usarContactoPedido: true, contactoNombre: true, contactoTelefono: true,
            formulario: { select: { numero: true } }, ubicacion: { select: { nombre: true } },
            pedidoExterno: { select: { externalId: true, hoja: true, fechaCompra: true, fechaEntrega: true, productos: true,
                ubicacionTexto: true, modalidad: true, canal: true, nombreCliente: true, telefonoCliente: true } },
            respuestas: { select: { valor: true, pregunta: { select: { codigo: true, texto: true, tipo: true } } } },
            categorias: { select: { categoria: { select: { id: true, nombre: true } } } },
            caso: { select: { id: true, estado: true, prioridad: true, responsableId: true, version: true,
                observacionInterna: true, inconveniente: true, productoAfectado: true, errorConfirmado: true, solucion: true,
                solucionAceptada: true, seguimientoAt: true, cierreMotivo: true, contactoAt: true,
                eventos: { select: { id: true, accion: true, estadoAntes: true, estadoDespues: true, actorId: true, createdAt: true, detalle: true }, orderBy: { createdAt: 'asc' } },
                compensaciones: { select: { id: true, tipo: true, estado: true, importe: true, descripcion: true, observacion: true, actorId: true, createdAt: true }, orderBy: { createdAt: 'asc' } } } },
        } })
        if (!opinion) throw new VozClienteError('Opinión no encontrada.', 404)
        const puedeCaso = tienePermisoEnSesion(auth.session, 'permisoVozCasos')
        const auditoria = await prisma.vozAuditoria.findMany({ where: { entidad: 'OPINION', entidadId: id }, select: { id: true, accion: true, actorId: true, createdAt: true, detalle: true }, orderBy: { createdAt: 'asc' } })
        const actores = [...new Set([opinion.caso?.responsableId, ...(opinion.caso?.eventos.map(e => e.actorId) ?? []), ...(opinion.caso?.compensaciones.map(c => c.actorId) ?? []), ...auditoria.map(e => e.actorId)].filter((x): x is string => !!x))]
        const empleados = puedeCaso && actores.length ? await prisma.empleado.findMany({ where: { id: { in: actores } }, select: { id: true, nombre: true, apellido: true } }) : []
        const { contactoNombre, contactoTelefono, usarContactoPedido, ...visible } = opinion
        return NextResponse.json({ ...visible,
            contactoNombre: puedeCaso && opinion.deseaContacto ? contactoNombre || (usarContactoPedido ? opinion.pedidoExterno?.nombreCliente : null) : null,
            contactoTelefono: puedeCaso && opinion.deseaContacto ? contactoTelefono || (usarContactoPedido ? opinion.pedidoExterno?.telefonoCliente : null) : null,
            pedidoExterno: opinion.pedidoExterno ? { ...opinion.pedidoExterno, nombreCliente: undefined, telefonoCliente: undefined } : null,
            caso: puedeCaso ? opinion.caso : opinion.caso ? { id: opinion.caso.id, estado: opinion.caso.estado, prioridad: opinion.caso.prioridad } : null,
            actores: puedeCaso ? empleados : [], auditoria: puedeCaso ? auditoria : [] }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
