import { NextResponse } from 'next/server'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { validarConsultaPedidos } from '@/lib/voz-cliente/pedidos-externos'
import { pedidosExternosVoz } from '@/lib/voz-cliente/pedidos-externos-servicio'
import { objeto, VozClienteError } from '@/lib/voz-cliente/reglas'

export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozInvitaciones')
    if (auth.rechazo) return auth.rechazo
    try {
        const cuerpo = await request.text()
        if (cuerpo.length > 4096) throw new VozClienteError('Consulta demasiado grande.', 413)
        const filtros = validarConsultaPedidos(objeto(JSON.parse(cuerpo)))
        const resultado = await pedidosExternosVoz.consultar(filtros)
        return NextResponse.json(resultado, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) { return errorVoz(error) }
}
