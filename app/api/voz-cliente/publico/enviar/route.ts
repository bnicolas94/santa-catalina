import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { errorConflictoPublico, errorVoz } from '@/lib/voz-cliente/api'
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
        const resultado = await enviarOpinionPublica(await leerJsonVoz(request, 16_000))
        return NextResponse.json(resultado, { headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
    } catch (error) {
        const diagnostico = error instanceof VozClienteError && 'diagnostico' in error
        if (diagnostico) console.warn('Voz del cliente: conflicto de serialización en recepción pública')
        const respuesta = diagnostico ? errorConflictoPublico(error as VozClienteError) : errorVoz(error)
        respuesta.headers.set('Cache-Control', 'private, no-store')
        respuesta.headers.set('Referrer-Policy', 'no-referrer')
        return respuesta
    }
}
