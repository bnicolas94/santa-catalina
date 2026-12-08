import assert from 'node:assert/strict'
import test from 'node:test'
import type { PrismaClient } from '@prisma/client'
import { CONFIG_INICIAL, inicializarVozCliente } from './inicial'

test('la inicialización repetida conserva una configuración modificada', async () => {
    const config = new Map<string, { valor: unknown }>()
    const formularios = new Map<number, { id: string; numero: number }>()
    const preguntas = new Set<string>()
    const categorias = new Set<string>()
    const tx = {
        vozFormularioVersion: { upsert: async ({ where, create }: { where: { numero: number }; create: { id: string; numero: number } }) => {
            if (!formularios.has(where.numero)) formularios.set(where.numero, create)
            return formularios.get(where.numero)
        } },
        vozPregunta: { createMany: async ({ data }: { data: Array<{ formularioId: string; codigo: string }> }) => {
            data.forEach(p => preguntas.add(`${p.formularioId}:${p.codigo}`))
        } },
        vozCategoria: { upsert: async ({ where, create }: { where: { formularioId_codigo: { formularioId: string; codigo: string } }; create: { id: string } }) => {
            categorias.add(`${where.formularioId_codigo.formularioId}:${where.formularioId_codigo.codigo}`)
            return create
        } },
        vozConfiguracion: { upsert: async ({ where, create }: { where: { clave: string }; create: { valor: unknown } }) => {
            if (!config.has(where.clave)) config.set(where.clave, create)
        } },
    }
    const db = { $transaction: (fn: (value: never) => Promise<unknown>) => fn(tx as never) } as unknown as Pick<PrismaClient, '$transaction'>
    const primero = await inicializarVozCliente(db)
    config.get('general')!.valor = { ...CONFIG_INICIAL, recurrenciaCasos: 5 }
    const segundo = await inicializarVozCliente(db)
    assert.deepEqual(primero, segundo)
    assert.equal(formularios.size, 1)
    assert.equal(preguntas.size, primero.preguntas)
    assert.equal(categorias.size, primero.categorias)
    assert.equal((config.get('general')!.valor as { recurrenciaCasos: number }).recurrenciaCasos, 5)
})
