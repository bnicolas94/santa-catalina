import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { autorizarVozAlguno, errorVoz } from '@/lib/voz-cliente/api'

export async function GET() {
    const auth = await autorizarVozAlguno(['permisoVozVer', 'permisoVozCasos', 'permisoVozEstadisticas', 'permisoVozOportunidades', 'permisoVozConfiguracion'])
    if (auth.rechazo) return auth.rechazo
    try {
        const [sedes, categorias, aspectos, canales, responsables] = await Promise.all([
            prisma.ubicacion.findMany({ where: { tipo: 'LOCAL' }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
            prisma.vozCategoria.findMany({ where: { formulario: { publicadaAt: { not: null } }, activa: true, codigo: { not: 'ninguno' } },
                distinct: ['codigo'], select: { id: true, codigo: true, nombre: true, padreId: true }, orderBy: { nombre: 'asc' } }),
            prisma.vozPregunta.findMany({ where: { formulario: { publicadaAt: { not: null } }, tipo: 'ASPECTO', activa: true },
                distinct: ['codigo'], select: { codigo: true, texto: true }, orderBy: [{ formulario: { numero: 'desc' } }, { orden: 'asc' }] }),
            prisma.vozPedidoExterno.findMany({ where: { canal: { not: null }, opinion: { isNot: null } }, distinct: ['canal'], select: { canal: true }, take: 100 }),
            prisma.empleado.findMany({ where: { activo: true }, select: { id: true, nombre: true, apellido: true }, orderBy: { nombre: 'asc' }, take: 500 }),
        ])
        return NextResponse.json({ sedes, categorias, aspectos, canales: canales.map(c => c.canal).filter(Boolean),
            responsables: tienePermisoEnSesion(auth.session, 'permisoVozCasos') || tienePermisoEnSesion(auth.session, 'permisoVozOportunidades') ? responsables : [] },
        { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
