import { NextResponse } from 'next/server'
import { errorVoz } from '@/lib/voz-cliente/api'
import { exigirLimitePublico } from '@/lib/voz-cliente/limite-publico'
import { enviarOpinionPublica } from '@/lib/voz-cliente/publico'
import { VozClienteError } from '@/lib/voz-cliente/reglas'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
    try {
        if (Number(request.headers.get('content-length') ?? 0) > 16_000) throw new VozClienteError('La respuesta es demasiado extensa.', 413)
        const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
            ?? request.headers.get('x-real-ip')?.trim() ?? 'desconocida'
        await exigirLimitePublico(ip, 'enviar_opinion', 8)
        const raw = await request.text()
        if (raw.length > 16_000) throw new VozClienteError('La respuesta es demasiado extensa.', 413)
        const resultado = await enviarOpinionPublica(JSON.parse(raw))
        return NextResponse.json(resultado, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) {
        const respuesta = errorVoz(error)
        respuesta.headers.set('Cache-Control', 'private, no-store')
        return respuesta
    }
}
