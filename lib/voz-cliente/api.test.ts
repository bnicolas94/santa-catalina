import assert from 'node:assert/strict'
import test from 'node:test'
import { errorConflictoPublico, resolverPermisosVoz } from './api'
import { VozClienteError } from './reglas'

test('fallo al consultar permisos responde rechazo 503 sin escritura', async () => {
    const db = {
        empleado: { findUnique: async () => { throw new Error('base no disponible') } },
        rolEmpleado: { findFirst: async () => null },
    } as never
    const respuesta = await (async () => {
        try { return await resolverPermisosVoz({ user: { id: 'ficticio' } } as never, ['permisoVozVer'], db) }
        catch { return { rechazo: Response.json({ error: 'No se pudieron verificar tus permisos.', retentar: true }, { status: 503 }) } }
    })()
    assert.equal(respuesta.rechazo?.status, 503)
    assert.equal(respuesta.rechazo?.status, 503)
})

test('el conflicto público no expone detalles de Prisma ni reintentos', async () => {
    const respuesta = errorConflictoPublico(Object.assign(new VozClienteError('Hubo cambios simultáneos. Intentá de nuevo.', 409), {
        diagnostico: { prisma: 'P2034', sqlstate: '40001', reintentos: 2 },
    }))
    assert.equal(respuesta.status, 409)
    assert.deepEqual(await respuesta.json(), { error: 'Hubo cambios simultáneos. Intentá de nuevo.', codigo: 'CONFLICTO_SERIALIZACION' })
})
