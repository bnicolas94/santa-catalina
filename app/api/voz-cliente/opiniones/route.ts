import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { autorizarVozAlguno, errorVoz } from '@/lib/voz-cliente/api'
import { leerFiltrosVoz, whereVoz } from '@/lib/voz-cliente/panel-filtros'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

export async function GET(request: Request) {
    const auth = await autorizarVozAlguno(['permisoVozVer', 'permisoVozCasos'])
    if (auth.rechazo) return auth.rechazo
    try {
        const params = new URL(request.url).searchParams, f = leerFiltrosVoz(params)
        const pagina = Number(params.get('pagina') ?? 1), tamano = Number(params.get('tamano') ?? 20)
        if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > 100000 || !Number.isSafeInteger(tamano) || tamano < 1 || tamano > 100) throw new VozClienteError('Paginación inválida.')
        const orden = params.get('orden') ?? 'fecha', direccion: Prisma.SortOrder = params.get('direccion') === 'asc' ? 'asc' : 'desc'
        if (!['fecha', 'calificacion', 'prioridad'].includes(orden)) throw new VozClienteError('Orden inválido.')
        const orderBy: Prisma.VozOpinionOrderByWithRelationInput[] = orden === 'fecha' ? [{ createdAt: direccion }, { id: 'desc' }] :
            orden === 'calificacion' ? [{ calificacion: direccion }, { createdAt: 'desc' as const }] : [{ prioridad: direccion }, { createdAt: 'desc' as const }]
        const contacto = tienePermisoEnSesion(auth.session, 'permisoVozCasos')
        const where = whereVoz(f, false, contacto)
        const [total, opiniones] = await prisma.$transaction([
            prisma.vozOpinion.count({ where }),
            prisma.vozOpinion.findMany({ where, orderBy, skip: (pagina - 1) * tamano, take: tamano,
                select: { id: true, tipo: true, createdAt: true, calificacion: true, recompra: true, comentario: true,
                    prioridad: true, riesgoAlimentario: true, revisadaAt: true, deseaContacto: true, usarContactoPedido: true, contactoNombre: true, modalidad: true,
                    ubicacion: { select: { nombre: true } }, pedidoExterno: { select: { externalId: true, hoja: true, modalidad: true, canal: true, ubicacionTexto: true, nombreCliente: true } },
                    categorias: { select: { categoria: { select: { nombre: true } } } },
                    caso: { select: { id: true, estado: true, responsableId: true, prioridad: true, seguimientoAt: true } } } }),
        ])
        return NextResponse.json({ opiniones: opiniones.map(o => ({ ...o,
            cliente: contacto && o.deseaContacto ? o.contactoNombre || (o.usarContactoPedido ? o.pedidoExterno?.nombreCliente : null) : null,
            contactoNombre: undefined, usarContactoPedido: undefined, pedidoExterno: o.pedidoExterno ? { ...o.pedidoExterno, nombreCliente: undefined } : null })),
            total, pagina, tamano }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
