import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { cambiarEvidencias } from '@/lib/voz-cliente/oportunidades'
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const auth = await autorizarVoz('permisoVozOportunidades'); if (auth.rechazo) return auth.rechazo
    try { return NextResponse.json(await cambiarEvidencias((await params).id, await leerJsonVoz(request), auth.user.id!), { headers: { 'Cache-Control': 'no-store' } }) } catch (e) { return errorVoz(e) }
}
