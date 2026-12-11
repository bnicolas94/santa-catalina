import assert from 'node:assert/strict'
import test from 'node:test'
import { leerJsonVoz } from './leer-json'

test('límite en bytes con cuerpo sin Content-Length', async () => {
    const solicitud = (body: string) => new Request('http://localhost', {
        method: 'POST', body, headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
    assert.equal(await leerJsonVoz(solicitud('"á"'), 4), 'á')
    await assert.rejects(leerJsonVoz(solicitud('"á"'), 3), { status: 413 })
    await assert.rejects(leerJsonVoz(solicitud('{')), SyntaxError)
})
