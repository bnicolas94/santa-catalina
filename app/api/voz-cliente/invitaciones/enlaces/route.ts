import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { guardarEnlaceGeneral, urlEnlaceGeneral } from '@/lib/voz-cliente/enlaces-generales'

const headers = { 'Cache-Control': 'private, no-store' }
export async function GET() {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const [enlaces, sedes] = await Promise.all([
            prisma.vozEnlaceGeneral.findMany({ orderBy: { createdAt: 'desc' }, include: { ubicacion: { select: { nombre: true } } } }),
            prisma.ubicacion.findMany({ where: { activo: true, tipo: 'LOCAL' }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
        ])
        return NextResponse.json({ enlaces: enlaces.map(e => ({ ...e, url: urlEnlaceGeneral(e.codigo) })), sedes }, { headers })
    } catch (e) { return errorVoz(e) }
}

export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const enlace = await guardarEnlaceGeneral(await request.json(), auth.user.id!)
        return NextResponse.json({ id: enlace.id }, { headers })
    } catch (e) { return errorVoz(e) }
}
