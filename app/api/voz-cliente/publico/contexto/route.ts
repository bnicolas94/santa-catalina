import { NextResponse } from 'next/server'
import { exigirLimitePublico } from '@/lib/voz-cliente/limite-publico'
import { obtenerContextoPublico } from '@/lib/voz-cliente/publico'
import { errorVoz } from '@/lib/voz-cliente/api'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
    try {
        const url = new URL(request.url)
        const tipo = url.searchParams.get('tipo')
        const acceso = tipo === 'invitacion' ? { tipo, token: url.searchParams.get('token') }
            : tipo === 'enlace' ? { tipo, codigo: url.searchParams.get('codigo') } : { tipo }
        const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
            ?? request.headers.get('x-real-ip')?.trim() ?? 'desconocida'
        await exigirLimitePublico(ip, 'contexto_opinion', 60)
        const contexto = await obtenerContextoPublico(acceso)
        return NextResponse.json(contexto.publico, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) {
        const respuesta = errorVoz(error)
        respuesta.headers.set('Cache-Control', 'private, no-store')
        return respuesta
    }
}
