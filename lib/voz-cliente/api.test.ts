import assert from 'node:assert/strict'
import test from 'node:test'
import { autorizarVozAlguno, errorConflictoPublico } from './api'
import { VozClienteError } from './reglas'

test('fallo al consultar permisos responde rechazo 503 sin escritura', async () => {
    let escrituras = 0
    const db = {
        empleado: { findUnique: async () => { throw new Error('base no disponible') } },
        rolEmpleado: { findFirst: async () => null },
        $executeRaw: async () => { escrituras++ },
    } as never
    const resultado = await autorizarVozAlguno(['permisoVozVer'], {
        getSession: async () => ({ user: { id: 'ficticio', permisos: { permisoVozVer: true } } } as never),
        db,
    })
    const respuesta = resultado.rechazo
    assert.equal(respuesta?.status, 503)
    assert.equal(escrituras, 0)
    assert.deepEqual(await respuesta!.json(), { error: 'No se pudieron verificar tus permisos.', retentar: true })
})

test('el conflicto público no expone detalles de Prisma ni reintentos', async () => {
    const respuesta = errorConflictoPublico(Object.assign(new VozClienteError('Hubo cambios simultáneos. Intentá de nuevo.', 409), {
        diagnostico: { prisma: 'P2034', sqlstate: '40001', reintentos: 2 },
    }))
    assert.equal(respuesta.status, 409)
    assert.deepEqual(await respuesta.json(), { error: 'Hubo cambios simultáneos. Intentá de nuevo.', codigo: 'CONFLICTO_SERIALIZACION' })
})
