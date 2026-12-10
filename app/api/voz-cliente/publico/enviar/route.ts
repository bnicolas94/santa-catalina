import { NextResponse } from 'next/server'
import { errorVoz } from '@/lib/voz-cliente/api'
import { exigirLimitePublico } from '@/lib/voz-cliente/limite-publico'
import { enviarOpinionPublica } from '@/lib/voz-cliente/publico'
import { VozClienteError } from '@/lib/voz-cliente/reglas'
import { ipPublica } from '@/lib/voz-cliente/ip-publica'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
    try {
        if (Number(request.headers.get('content-length') ?? 0) > 16_000) throw new VozClienteError('La respuesta es demasiado extensa.', 413)
        const ip = ipPublica(request.headers)
        await exigirLimitePublico(ip, 'enviar_opinion', 8)
        const raw = await request.text()
        if (raw.length > 16_000) throw new VozClienteError('La respuesta es demasiado extensa.', 413)
        const resultado = await enviarOpinionPublica(JSON.parse(raw))
        return NextResponse.json(resultado, { headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
    } catch (error) {
        const respuesta = errorVoz(error)
        respuesta.headers.set('Cache-Control', 'private, no-store')
        respuesta.headers.set('Referrer-Policy', 'no-referrer')
        return respuesta
    }
}
