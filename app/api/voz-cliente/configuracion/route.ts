import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { actualizarConfiguracionVoz, obtenerConfiguracionVoz } from '@/lib/voz-cliente/configuracion'
import { objeto } from '@/lib/voz-cliente/reglas'

export async function GET() {
    const auth = await autorizarVoz('permisoVozConfiguracion')
    if (auth.rechazo) return auth.rechazo
    try { return NextResponse.json(await obtenerConfiguracionVoz(), { headers: { 'Cache-Control': 'private, no-store' } }) }
    catch (error) { return errorVoz(error) }
}

export async function PATCH(request: Request) {
    const auth = await autorizarVoz('permisoVozConfiguracion')
    if (auth.rechazo) return auth.rechazo
    try {
        const input = objeto(await leerJsonVoz(request))
        const resultado = await actualizarConfiguracionVoz(input.valor, input.version as number, auth.user.id!)
        return NextResponse.json(resultado, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
