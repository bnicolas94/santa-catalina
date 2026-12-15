import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarPostulaciones } from '@/lib/postulaciones/auth'

export async function GET() {
    const auth = await autorizarPostulaciones()
    if (auth.rechazo) return auth.rechazo
    const pruebas = await prisma.pruebaPostulante.findMany({
        orderBy: { createdAt: 'desc' }, take: 100,
        select: { id: true, version: true, nombre: true, email: true, venceAt: true, inicioAt: true, entregaAt: true, anuladaAt: true, createdAt: true, revision: true },
    })
    return NextResponse.json(pruebas)
}

export async function POST() {
    const auth = await autorizarPostulaciones()
    if (auth.rechazo) return auth.rechazo
    return NextResponse.json({ error: 'Las nuevas invitaciones se crean en Evaluación de candidatos.' }, { status: 410 })
}
