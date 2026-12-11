import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { ejecutarRecurrencias } from '@/lib/voz-cliente/recurrencias'
export async function GET() {
    const auth = await autorizarVoz('permisoVozOportunidades'); if (auth.rechazo) return auth.rechazo
    try { return NextResponse.json(await prisma.vozEjecucionRecurrencia.findMany({ orderBy: { inicioAt: 'desc' }, take: 20 }), { headers: { 'Cache-Control': 'private, no-store' } }) } catch (e) { return errorVoz(e) }
}
export async function POST(request: Request) {
    const auth = await autorizarVoz('permisoVozOportunidades'); if (auth.rechazo) return auth.rechazo
    try { await leerJsonVoz(request, 4096); return NextResponse.json(await ejecutarRecurrencias('MANUAL', auth.user.id!), { headers: { 'Cache-Control': 'no-store' } }) } catch (e) { return errorVoz(e) }
}
