import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { obtenerConfiguracionVoz } from '@/lib/voz-cliente/configuracion'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { guardarEnlaceGeneral, motivosDisponibilidad, urlEnlaceGeneral } from '@/lib/voz-cliente/enlaces-generales'

const headers = { 'Cache-Control': 'private, no-store' }
export async function GET(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const p = new URL(request.url).searchParams
        const pagina = Math.max(1, Math.min(10000, Number(p.get('pagina')) || 1) | 0)
        const sede = p.get('sede')
        const estado = p.get('estado')
        const where = {
            nombre: { contains: (p.get('nombre') ?? '').slice(0, 120), mode: 'insensitive' as const },
            ...(p.get('origen') ? { origen: p.get('origen')! } : {}),
            ...(sede ? { ubicacionId: sede === '-' ? null : sede } : {}),
            ...(estado ? { activo: estado === 'activo' } : {}),
        }
        const [enlaces, sedes, total, config, publicado] = await Promise.all([
            prisma.vozEnlaceGeneral.findMany({ where, skip: (pagina - 1) * 25, take: 25,
                orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], include: { ubicacion: { select: { nombre: true, activo: true, tipo: true } } } }),
            prisma.ubicacion.findMany({ where: { activo: true, tipo: 'LOCAL' }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
            prisma.vozEnlaceGeneral.count({ where }), obtenerConfiguracionVoz(),
            prisma.vozFormularioVersion.count({ where: { publicadaAt: { not: null } } }),
        ])
        return NextResponse.json({ enlaces: enlaces.map(e => {
            const url = urlEnlaceGeneral(e.codigo)
            const motivos = motivosDisponibilidad(e, config.valor, publicado > 0, url)
            return { ...e, url: motivos.length ? null : url, motivos, pruebaLocal: Boolean(url && process.env.NODE_ENV !== 'production' && process.env.VOZ_LOCAL_QR === 'true') }
        }), sedes, total, pagina }, { headers })
    } catch (e) { return errorVoz(e) }
}

export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const enlace = await guardarEnlaceGeneral(await leerJsonVoz(request), auth.user.id!)
        return NextResponse.json({ id: enlace.id }, { headers })
    } catch (e) { return errorVoz(e) }
}
