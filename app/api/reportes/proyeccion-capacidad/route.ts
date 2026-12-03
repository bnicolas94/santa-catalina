import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { obtenerFuentesProyeccion } from '@/lib/services/reportes-proyeccion-capacidad'

export async function GET(request: Request) {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 })
    if (!tienePermisoEnSesion(session, 'permisoReportes')) return NextResponse.json({ error: 'Sin permiso de Reportes.' }, { status: 403 })
    const params = new URL(request.url).searchParams
    const user = session.user as { rol?: string } | undefined
    try { return NextResponse.json({ fuentes: await obtenerFuentesProyeccion(params.get('desde') ?? '', params.get('hasta') ?? ''), puedeValidar: user?.rol === 'ADMIN' }, { headers: { 'Cache-Control': 'private, no-store' } }) }
    catch (error) { console.error('Proyección de capacidad:', error); return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo cargar la proyección.' }, { status: 400 }) }
}
