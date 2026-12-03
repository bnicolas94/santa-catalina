import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { cambiarValidacionDotacion, guardarAsignacionProductiva, listarConfiguracionProductiva } from '@/lib/services/reportes-productividad-laboral'

async function usuario() { const session = await getServerSession(authOptions); return session?.user as { id?: string; rol?: string } | undefined }
export async function GET() {
    const user = await usuario()
    if (!user?.id) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
    if (user.rol !== 'ADMIN') return NextResponse.json({ error: 'Sólo ADMIN puede consultar esta configuración.' }, { status: 403 })
    return NextResponse.json(await listarConfiguracionProductiva(), { headers: { 'Cache-Control': 'private, no-store' } })
}
async function mutar(request: Request, borrar: boolean) {
    const user = await usuario()
    if (!user?.id) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
    if (user.rol !== 'ADMIN') return NextResponse.json({ error: 'Sólo ADMIN puede editar equipos.' }, { status: 403 })
    try {
        const data = await request.json()
        return NextResponse.json(data.accion === 'validar_dotacion'
            ? await cambiarValidacionDotacion(data, user.id, borrar)
            : await guardarAsignacionProductiva(data, user.id, borrar))
    }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo guardar la asignación.' }, { status: 400 }) }
}
export async function POST(request: Request) { return mutar(request, false) }
export async function DELETE(request: Request) { return mutar(request, true) }
