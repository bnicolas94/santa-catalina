import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

// GET /api/gastos/categorias
export async function GET() {
    try {
        const categorias = await prisma.categoriaGasto.findMany({
            where: { activo: true },
            orderBy: { nombre: 'asc' },
        })
        return NextResponse.json(categorias)
    } catch (error) {
        console.error('Error fetching categorias de gasto:', error)
        return NextResponse.json({ error: 'Error al obtener categorías' }, { status: 500 })
    }
}

// POST /api/gastos/categorias
export async function POST(request: Request) {
    try {
        const body = await request.json()
        const { nombre, descripcion, color, esOperativo } = body
        if (esOperativo !== undefined) {
            const session = await getServerSession(authOptions)
            if (!session) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
            if ((session.user as { rol?: string })?.rol !== 'ADMIN') {
                return NextResponse.json({ error: 'Sólo ADMIN puede clasificar gastos.' }, { status: 403 })
            }
            if (typeof esOperativo !== 'boolean') return NextResponse.json({ error: 'Clasificación inválida.' }, { status: 400 })
        }

        if (!nombre) {
            return NextResponse.json({ error: 'El nombre es obligatorio' }, { status: 400 })
        }

        const categoria = await prisma.categoriaGasto.create({
            data: {
                nombre,
                descripcion: descripcion || null,
                color: color || '#808080',
                esOperativo,
            },
        })

        return NextResponse.json(categoria, { status: 201 })
    } catch (error) {
        console.error('Error creating categoria de gasto:', error)
        return NextResponse.json({ error: 'Error al crear la categoría' }, { status: 500 })
    }
}
