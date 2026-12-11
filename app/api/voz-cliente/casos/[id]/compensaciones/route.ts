import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { registrarCompensacion } from '@/lib/voz-cliente/panel-casos'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const auth = await autorizarVoz('permisoVozCasos')
    if (auth.rechazo) return auth.rechazo
    try { return NextResponse.json(await registrarCompensacion((await params).id, await leerJsonVoz(request), auth.user.id!), { status: 201, headers: { 'Cache-Control': 'no-store' } }) }
    catch (error) { return errorVoz(error) }
}
