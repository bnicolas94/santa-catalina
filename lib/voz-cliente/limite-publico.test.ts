import assert from 'node:assert/strict'
import test from 'node:test'
import type { PrismaClient } from '@prisma/client'
import { exigirLimitePublico } from './limite-publico'

test('el contador compartido bloquea solicitudes concurrentes sin guardar IP en claro', async () => {
    const contadores = new Map<string, number>()
    const db = { vozLimitePublico: { upsert: async ({ where }: { where: { claveHash_ventanaAt: { claveHash: string } } }) => {
        const clave = where.claveHash_ventanaAt.claveHash
        const intentos = (contadores.get(clave) ?? 0) + 1
        contadores.set(clave, intentos)
        return { intentos }
    } } } as unknown as Pick<PrismaClient, 'vozLimitePublico'>
    const resultados = await Promise.allSettled(Array.from({ length: 5 }, () => exigirLimitePublico('192.0.2.1', 'enviar_opinion', 3, new Date('2026-12-08T12:30:00Z'), db, 'secreto-de-pruebas-seguro')))
    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 3)
    assert.equal(resultados.filter(r => r.status === 'rejected').length, 2)
    assert.equal([...contadores.keys()][0].includes('192.0.2.1'), false)
})
