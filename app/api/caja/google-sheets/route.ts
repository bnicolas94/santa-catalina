import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { guardarConfiguracionSheetCaja, guardarSucursalesSheet, resumenGoogleSheetsCaja, sincronizarGoogleSheetsCaja } from '@/lib/services/google-sheets-caja.service'

export const maxDuration = 60

async function exigirAdmin() {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 })
    const usuario = session.user as { id?: string; rol?: string }
    if (usuario.rol !== 'ADMIN' || !usuario.id) return NextResponse.json({ error: 'Sólo ADMIN puede administrar esta integración.' }, { status: 403 })
    return usuario as { id: string; rol: string }
}

export async function GET(request: Request) {
    const usuario = await exigirAdmin(); if (usuario instanceof NextResponse) return usuario
    const { searchParams } = new URL(request.url)
    try { return NextResponse.json(await resumenGoogleSheetsCaja({
        pagina: Number(searchParams.get('pagina') || 1),
        porPagina: 10,
        ubicacion: searchParams.get('ubicacion') || '',
        pago: searchParams.get('pago') || '',
        modalidad: searchParams.get('modalidad') || '',
        fecha: searchParams.get('fecha') || '',
    })) }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo consultar la integración.' }, { status: 503 }) }
}

export async function PATCH(request: Request) {
    const usuario = await exigirAdmin(); if (usuario instanceof NextResponse) return usuario
    try {
        const body = await request.json()
        if (body.sucursales !== undefined) await guardarSucursalesSheet(body.sucursales, usuario.id)
        if (body.config !== undefined) await guardarConfiguracionSheetCaja(body.config, usuario.id)
        return NextResponse.json(await resumenGoogleSheetsCaja())
    } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo guardar la integración.' }, { status: 400 })
    }
}

export async function POST() {
    const usuario = await exigirAdmin(); if (usuario instanceof NextResponse) return usuario
    try {
        const resultado = await sincronizarGoogleSheetsCaja(true)
        if (resultado.error) return NextResponse.json({ error: resultado.error }, { status: 502 })
        return NextResponse.json(resultado)
    }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo sincronizar.' }, { status: 502 }) }
}
