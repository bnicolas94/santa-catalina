import { NextResponse } from 'next/server'
import { exigirLimitePublico } from '@/lib/voz-cliente/limite-publico'
import { obtenerContextoPublico } from '@/lib/voz-cliente/publico'
import { errorVoz } from '@/lib/voz-cliente/api'
import { VozClienteError } from '@/lib/voz-cliente/reglas'
import { ipPublica } from '@/lib/voz-cliente/ip-publica'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
    try {
        if (Number(request.headers.get('content-length') ?? 0) > 2048) throw new VozClienteError('Solicitud demasiado extensa.', 413)
        const raw = await request.text()
        if (raw.length > 2048) throw new VozClienteError('Solicitud demasiado extensa.', 413)
        const ip = ipPublica(request.headers)
        await exigirLimitePublico(ip, 'contexto_opinion', 60)
        const contexto = await obtenerContextoPublico(JSON.parse(raw))
        return NextResponse.json(contexto.publico, { headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
    } catch (error) {
        const respuesta = errorVoz(error)
        respuesta.headers.set('Cache-Control', 'private, no-store')
        respuesta.headers.set('Referrer-Policy', 'no-referrer')
        return respuesta
    }
}
