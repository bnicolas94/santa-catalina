import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { validarConsultaPedidos } from '@/lib/voz-cliente/pedidos-externos'
import { pedidosExternosVoz } from '@/lib/voz-cliente/pedidos-externos-servicio'
import { objeto } from '@/lib/voz-cliente/reglas'

export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const filtros = validarConsultaPedidos(objeto(await leerJsonVoz(request, 4096)))
        const resultado = await pedidosExternosVoz.consultar(filtros)
        return NextResponse.json(resultado, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
