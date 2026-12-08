import { createHmac } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { VozClienteError } from './reglas'

// La clave persistida es un HMAC: nunca se guarda la IP en claro.
export async function exigirLimitePublico(
    ip: string, accion: string, maximo: number, ahora = new Date(),
    db: Pick<PrismaClient, 'vozLimitePublico'> = prisma,
    secreto = process.env.NEXTAUTH_SECRET,
) {
    if (!secreto || secreto.length < 16) throw new Error('Falta configurar el secreto del servidor.')
    if (!ip || ip.length > 100 || !/^[a-z0-9_-]{1,40}$/.test(accion)) throw new VozClienteError('Solicitud inválida.')
    if (!Number.isSafeInteger(maximo) || maximo < 1) throw new Error('Límite inválido.')
    const ventanaAt = new Date(Math.floor(ahora.getTime() / 3_600_000) * 3_600_000)
    const claveHash = createHmac('sha256', secreto).update(`${accion}:${ip}`).digest('hex')
    const registro = await db.vozLimitePublico.upsert({ where: { claveHash_ventanaAt: { claveHash, ventanaAt } },
        create: { claveHash, ventanaAt, intentos: 1 }, update: { intentos: { increment: 1 } } })
    if (registro.intentos > maximo) throw new VozClienteError('Demasiadas solicitudes. Intentá más tarde.', 429)
}
