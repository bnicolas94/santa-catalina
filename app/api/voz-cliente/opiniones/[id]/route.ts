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
        const opinion = await prisma.vozOpinion.findUnique({ where: { id }, include: {
            formulario: { select: { numero: true } }, ubicacion: { select: { nombre: true } },
            pedidoExterno: { select: { externalId: true, hoja: true, fechaCompra: true, fechaEntrega: true, productos: true,
                ubicacionTexto: true, modalidad: true, canal: true, nombreCliente: true, telefonoCliente: true } },
            respuestas: { select: { valor: true, pregunta: { select: { codigo: true, texto: true, tipo: true } } } },
            categorias: { select: { categoria: { select: { id: true, nombre: true } } } },
            caso: { include: { eventos: { orderBy: { createdAt: 'asc' } }, compensaciones: { orderBy: { createdAt: 'asc' } } } },
        } })
        if (!opinion) throw new VozClienteError('Opinión no encontrada.', 404)
        const puedeCaso = tienePermisoEnSesion(auth.session, 'permisoVozCasos')
        const auditoria = await prisma.vozAuditoria.findMany({ where: { entidad: 'OPINION', entidadId: id }, select: { id: true, accion: true, actorId: true, createdAt: true, detalle: true }, orderBy: { createdAt: 'asc' } })
        const actores = [...new Set([opinion.caso?.responsableId, ...(opinion.caso?.eventos.map(e => e.actorId) ?? []), ...(opinion.caso?.compensaciones.map(c => c.actorId) ?? []), ...auditoria.map(e => e.actorId)].filter((x): x is string => !!x))]
        const empleados = puedeCaso && actores.length ? await prisma.empleado.findMany({ where: { id: { in: actores } }, select: { id: true, nombre: true, apellido: true } }) : []
        return NextResponse.json({ ...opinion,
            contactoNombre: puedeCaso && opinion.deseaContacto ? opinion.contactoNombre || (opinion.usarContactoPedido ? opinion.pedidoExterno?.nombreCliente : null) : null,
            contactoTelefono: puedeCaso && opinion.deseaContacto ? opinion.contactoTelefono || (opinion.usarContactoPedido ? opinion.pedidoExterno?.telefonoCliente : null) : null,
            pedidoExterno: opinion.pedidoExterno ? { ...opinion.pedidoExterno, nombreCliente: undefined, telefonoCliente: undefined } : null,
            caso: puedeCaso ? opinion.caso : opinion.caso ? { id: opinion.caso.id, estado: opinion.caso.estado, prioridad: opinion.caso.prioridad } : null,
            actores: puedeCaso ? empleados : [], auditoria: puedeCaso ? auditoria : [] }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
