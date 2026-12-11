import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { encode } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'

async function main() {
    const destino = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(destino.host + destino.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const origen = process.env.VOZ_HTTP_PRODUCCION === 'true' ? 'http://127.0.0.1:3163' : 'http://127.0.0.1:3161'
    const cookie = process.env.VOZ_HTTP_PRODUCCION === 'true' ? '__Secure-next-auth.session-token' : 'next-auth.session-token'
    const base = origen + '/api/voz-cliente'
    const secreto = process.env.NEXTAUTH_SECRET!
    const id = randomUUID()
    const pedido = await prisma.vozPedidoExterno.create({ data: { spreadsheetId: 'stage61', hoja: 'Prueba', externalId: id } })
    const formulario = await prisma.vozFormularioVersion.findFirstOrThrow()
    const invitacion = await prisma.vozInvitacion.create({ data: { pedidoExternoId: pedido.id, formularioId: formulario.id,
        creadaPorId: id, venceAt: new Date(Date.now() + 60000), tokenHash: 'FICTICIO-' + id } })
    await prisma.vozAuditoria.create({ data: { entidad: 'INVITACION', entidadId: invitacion.id, accion: 'REVOCAR', actorId: id,
        detalle: { motivo: 'Prueba', token: 'NO-EXPOSICION', telefono: 'NO-EXPOSICION' } } })
    const empleados: string[] = []
    try {
        let ultimoEmpleado = ""
        async function sesion(rol: string, activo = true, permiso?: string) {
            const e = await prisma.empleado.create({ data: { nombre: 'Auditoría ficticia', rol, activo } })
            empleados.push(e.id); ultimoEmpleado = e.id
            if (permiso) await prisma.permisoEmpleado.create({ data: { empleadoId: e.id, clave: permiso, permitido: true } })
            return encode({ secret: secreto, token: { id: e.id, rol, permisos: permiso ? { [permiso]: true } : {} } })
        }
        const detalle = '/invitaciones/' + invitacion.id
        const consultar = (ruta: string, token?: string, init?: RequestInit) => fetch(base + ruta, {
            ...init, headers: { ...init?.headers, ...(token ? { Cookie: cookie + '=' + token } : {}) },
        })
        assert.equal((await consultar(detalle)).status, 401)
        assert.equal((await consultar(detalle, 'invalido')).status, 401)
        const lector = await sesion('OPERARIO', true, 'permisoVozVer')
        assert.equal((await consultar(detalle, lector)).status, 403)
        assert.equal((await consultar('/invitaciones', lector, { method: 'PATCH' })).status, 403)
        const admin = await sesion('ADMIN')
        const gestor = await sesion('OPERARIO', true, 'permisoVozInvitaciones')
        for (const token of [admin, gestor]) {
            const r = await consultar(detalle, token)
            assert.equal(r.status, 200, await r.clone().text())
            const raw = await r.text()
            assert.match(raw, /Prueba/)
            assert.doesNotMatch(raw, /FICTICIO|NO-EXPOSICION|tokenHash/)
        }
        assert.equal((await consultar(detalle, await sesion('ADMIN', false))).status, 401)
        assert.equal((await consultar('/invitaciones/' + id, admin)).status, 404)
        assert.equal((await consultar('/invitaciones', gestor, { method: 'PATCH', body: '{}' })).status, 415)
        assert.equal((await consultar('/invitaciones', gestor, { method: 'PATCH',
            headers: { 'Content-Type': 'application/json' }, body: '{' })).status, 400)
        const csv = await consultar('/invitaciones/gestion?csv=sucursales', gestor)
        assert.equal(csv.status, 200)
        assert.match(await csv.text(), /"N\/D"/)
        for (const tipo of ['enlaces', 'opiniones']) {
            const r = await consultar('/invitaciones/gestion?csv=' + tipo, gestor)
            assert.equal(r.status, 200)
            assert.doesNotMatch(await r.text(), /totalGrupos|totalOpiniones/)
        }
        const rutas = [
            ['/formularios','GET'], ['/configuracion','PATCH'], ['/opiniones','GET'], ['/casos','POST'],
            ['/casos/x/compensaciones','POST'], ['/oportunidades','GET'], ['/oportunidades/x/acciones','POST'],
            ['/oportunidades/x/evaluaciones','POST'], ['/oportunidades/x/consolidar','POST'],
            ['/oportunidades/x/diario','GET'], ['/recurrencias','POST'], ['/invitaciones/pedidos','POST'],
            ['/invitaciones/enlaces','GET'], ['/invitaciones/enlaces/qr','GET'], ['/resumen','GET'], ['/exportar','GET'],
        ]
        for (const [ruta, method] of rutas) assert.equal((await consultar(ruta, undefined, { method })).status, 401, ruta)
        const casos = await sesion('OPERARIO', true, 'permisoVozCasos')
        for (const [ruta, token, legitimo] of [['/opiniones/' + id + '/revision', casos, 404], ['/recurrencias', admin, 200]] as const) {
            const req = { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json', Origin: 'https://otro.example' } }
            assert.equal((await consultar(ruta, token, req)).status, 403, ruta)
            req.headers.Origin = origen
            assert.equal((await consultar(ruta, token, { ...req,
                headers: { ...req.headers, 'Sec-Fetch-Site': 'cross-site' } })).status, 403, ruta)
            assert.equal((await consultar(ruta, token, req)).status, legitimo, ruta)
        }
        const degradado = await sesion('ADMIN')
        const empleadoId = ultimoEmpleado
        assert.equal((await consultar(detalle, degradado)).status, 200)
        await prisma.empleado.update({ where: { id: empleadoId }, data: { rol: 'OPERARIO' } })
        assert.equal((await consultar(detalle, degradado)).status, 403)
        await prisma.empleado.update({ where: { id: empleadoId }, data: { activo: false } })
        assert.equal((await consultar(detalle, degradado)).status, 401)
        await prisma.empleado.delete({ where: { id: empleadoId } })
        assert.equal((await consultar(detalle, degradado)).status, 401)
        const individual = await sesion('OPERARIO', true, 'permisoVozInvitaciones')
        assert.equal((await consultar(detalle, individual)).status, 200)
        if (process.env.VOZ_VERIFICAR_CSV_LIMITE === 'true') {
            const periodo = '/invitaciones/gestion?csv=invitaciones&desde=2024-01-01&hasta=2024-01-02&fuente=stage62-perf'
            assert.equal((await consultar(periodo, individual)).status, 400)
            const vacio = await consultar(periodo + '&referencia=inexistente', individual)
            assert.equal(vacio.status, 200)
        }
        await prisma.permisoEmpleado.deleteMany({ where: { empleadoId: ultimoEmpleado } })
        assert.equal((await consultar(detalle, individual)).status, 403)
        console.log('HTTP OK: sesión ausente, inválida y deshabilitada; lector, gestor, ADMIN, historial y formato')
    } finally {
        await prisma.vozAuditoria.deleteMany({ where: { entidadId: invitacion.id } })
        await prisma.vozInvitacion.delete({ where: { id: invitacion.id } })
        await prisma.vozPedidoExterno.delete({ where: { id: pedido.id } })
        await prisma.permisoEmpleado.deleteMany({ where: { empleadoId: { in: empleados } } })
        await prisma.empleado.deleteMany({ where: { id: { in: empleados } } })
    }
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
