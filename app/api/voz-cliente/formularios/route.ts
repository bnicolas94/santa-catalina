import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { formularioVigente, publicarFormulario } from '@/lib/voz-cliente/formularios'

export async function GET() {
    const auth = await autorizarVoz('permisoVozConfiguracion')
    if (auth.rechazo) return auth.rechazo
    try { return NextResponse.json(await formularioVigente(), { headers: { 'Cache-Control': 'private, no-store' } }) }
    catch (error) { return errorVoz(error) }
}

export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozConfiguracion')
    if (auth.rechazo) return auth.rechazo
    try {
        const version = await publicarFormulario(await leerJsonVoz(request), auth.user.id!)
        return NextResponse.json({ id: version.id, numero: version.numero }, { status: 201 })
    } catch (error) { return errorVoz(error) }
}
