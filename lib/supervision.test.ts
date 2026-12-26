import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { encode } from 'next-auth/jwt'
import middleware from '../middleware'
import { prisma } from './prisma'
import { perfil, valido, autorizadas, vistas } from './supervision'
import { disponibles, moduloPara } from './escritorio'
import { canAccessPath } from './access-control'

const supervision = perfil([{ clave: 'supervision.activo', permitido: true }])

test('el alcance predeterminado no permite exportar, imprimir ni consultar sin permisos', () => {
    assert.deepEqual(supervision, { activo: true, todos: false, exportar: false, imprimir: false })
    assert.equal(valido({ ...supervision, todos: 'true' }), false)
    assert.deepEqual(autorizadas({ supervision }), [])
    assert.equal(canAccessPath('/api/supervision', {}), false)
    assert.equal(canAccessPath('/api/supervision', { supervision }), true)
    const items = disponibles({ supervision, permisos: { permisoCaja: true } })
    assert.deepEqual(items.map(i => i.nombre), ['Saldos de caja', 'Movimientos de caja'])
    assert.equal(moduloPara('/caja', items), undefined)
    assert.equal(moduloPara('/supervision/cajas', items)?.nombre, 'Saldos de caja')
    assert.deepEqual(disponibles({ supervision: { ...supervision, todos: true } }), vistas)
    assert.equal(autorizadas({ supervision, permisos: { permisoPersonalAsistencia: true } }).some(v => v.id === 'borradores'), false)
    assert.equal(autorizadas({ supervision, permisos: { permisoPersonalLiquidaciones: true } }).some(v => v.id === 'borradores'), true)
})

test('el middleware aplica cambios inmediatos a un JWT previo sin tocar la base', async t => {
    const secret = crypto.randomUUID()
    const previo = process.env.NEXTAUTH_SECRET
    process.env.NEXTAUTH_SECRET = secret
    t.after(() => {
        if (previo === undefined) delete process.env.NEXTAUTH_SECRET
        else process.env.NEXTAUTH_SECRET = previo
    })
    const token = await encode({ secret, token: { id: 'prueba', permisos: { permisoCaja: true } } })
    let restringido = false
    let activo = true
    const delegado = prisma.empleado
    const original = delegado.findUnique
    t.after(() => { delegado.findUnique = original })
    Object.assign(delegado, { findUnique: async () => ({
        activo, permisosIndividuales: restringido ? [{ clave: 'supervision.activo' }] : [],
    }) })
    assert.notEqual(prisma.empleado.findUnique, original)
    const ejecutar = middleware as unknown as (r: NextRequest) => Promise<Response>
    const consultar = async (ruta: string, method = 'GET') => (await ejecutar(new NextRequest('http://localhost' + ruta, {
        method, headers: { Authorization: 'Bearer ' + token },
    }))).status
    assert.equal(await consultar('/api/caja', 'POST'), 200)
    restringido = true
    assert.equal(await consultar('/api/caja'), 403)
    assert.equal(await consultar('/caja'), 307)
    assert.equal(await consultar('/supervision/cajas'), 200)
    assert.equal(await consultar('/api/supervision'), 200)
    assert.equal(await consultar('/supervision/borradores'), 200)
    for (const metodo of ['POST', 'PATCH', 'PUT', 'DELETE']) {
        assert.equal(await consultar('/api/supervision', metodo), 403)
        assert.equal(await consultar('/api/caja', metodo), 403)
    }
    activo = false
    assert.equal(await consultar('/api/supervision'), 401)
})
