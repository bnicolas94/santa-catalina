import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { validarCambiosOperativos } from '@/lib/reportes/gastos-operativos'
import { revalidateTag } from 'next/cache'

export async function GET() {
    try {
        const categorias = await prisma.categoriaGasto.findMany({
            where: { activo: true },
            orderBy: { nombre: 'asc' }
        })
        return NextResponse.json(categorias)
    } catch (error) {
        console.error('Error fetching categories:', error)
        return NextResponse.json({ error: 'Error al obtener categorías' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const session = await getServerSession(authOptions)
        if (!session) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
        if ((session.user as { rol?: string })?.rol !== 'ADMIN') {
            return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
        }

        const cambios = validarCambiosOperativos(await request.json().catch(() => null))
        if (!cambios) return NextResponse.json({ error: 'Revisá las categorías seleccionadas.' }, { status: 400 })
        await prisma.$transaction(cambios.map(({ id, esOperativo }) => prisma.categoriaGasto.update({
            where: { id, esOperativo: !esOperativo },
            data: { esOperativo },
            select: { id: true },
        })))
        
        // Invalidar caché de reportes
        try {
            revalidateTag('reportes', { expire: 0 })
        } catch (e) {
            console.error('Error revalidating tag:', e)
        }

        return NextResponse.json({ success: true })
    } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025') {
            return NextResponse.json({ error: 'Una categoría cambió. Actualizá el reporte antes de volver a intentar.' }, { status: 409 })
        }
        console.error('Error updating category:', error)
        return NextResponse.json({ error: 'Error al actualizar categoría' }, { status: 500 })
    }
}
