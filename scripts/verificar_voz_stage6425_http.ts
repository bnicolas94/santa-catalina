import assert from 'node:assert/strict'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { encode } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'
import { CONFIG_INICIAL, inicializarVozCliente } from '@/lib/voz-cliente/inicial'
const u = new URL(process.env.DATABASE_URL ?? '')
assert.equal(u.hostname, 'host.docker.internal'); assert.equal(u.port, '55433'); assert.equal(u.pathname, '/voz_stage6423_linux')
const base = 'http://127.0.0.1:3183/api/voz-cliente'
async function main() {
    const actor = await prisma.empleado.create({ data: { nombre: 'Fixture6425', rol: 'ADMIN', activo: true } })
    const token = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { id: actor.id, rol: 'ADMIN' } })
    const ip = '127.65.' + parseInt(actor.id.slice(0, 2), 16) + '.' + parseInt(actor.id.slice(2, 4), 16)
    const call = (path: string, method = 'GET', data?: unknown, auth = token) => fetch(base + path, { method, headers: { Cookie: '__Secure-next-auth.session-token=' + auth, 'Content-Type': 'application/json', 'X-Real-IP': ip }, ...(data ? { body: JSON.stringify(data) } : {}) })
    if (process.env.VOZ_6425_FASE === 'exportaciones') {
        const form = await prisma.vozFormularioVersion.findFirstOrThrow()
        const sede = await prisma.ubicacion.create({ data: { nombre: 'CSV6425-' + randomUUID(), tipo: 'LOCAL' } })
        const marker = randomUUID()
        for (const tipo of ['LIBRE', 'VINCULADA'] as const) for (const estado of [null, 'NUEVA', 'RESUELTA'] as const) {
            const pedido = tipo === 'VINCULADA' ? await prisma.vozPedidoExterno.create({ data: { spreadsheetId: 'SINTETICO6425', hoja: 'FixtureCSV', externalId: randomUUID(), canal: 'CANAL6425' } }) : null
            await prisma.$transaction(async tx => {
                const invitation = pedido ? await tx.vozInvitacion.create({ data: { pedidoExternoId: pedido.id, formularioId: form.id, creadaPorId: actor.id, tokenHash: randomUUID(), createdAt: new Date('2026-12-11T10:00:00-03:00'), respondidaAt: new Date('2026-12-11T12:00:00-03:00'), venceAt: new Date('2026-12-18T10:00:00-03:00') } }) : null
                await tx.vozOpinion.create({ data: { formularioId: form.id, tipo, invitacionId: invitation?.id, pedidoExternoId: pedido?.id, ubicacionId: sede.id, modalidad: 'RETIRO', comentario: marker, calificacion: 5, createdAt: new Date('2026-12-11T12:00:00-03:00'), ...(estado ? { caso: { create: { estado } } } : {}) } })
            })
        }
        const common = new URLSearchParams({ periodo: 'personalizado', desde: '2026-12-11', hasta: '2026-12-11', q: marker })
        const variants = Array.from({ length: 10 }, () => new URLSearchParams(common))
        variants[1].set('sucursal', sede.id); variants[2].set('modalidad', 'RETIRO'); variants[3].set('canal', 'CANAL6425'); variants[4].set('tipo', 'LIBRE'); variants[5].set('tipo', 'VINCULADA'); variants[6].set('modalidad', 'DELIVERY')
        variants[7].set('desde', '2026-12-10'); variants[7].set('hasta', '2026-12-10'); variants[8].set('sucursal', 'sin_identificar'); variants[9].set('canal', 'CANAL_AUSENTE')
        for (const [index, params] of variants.entries()) {
            const list = await (await call('/opiniones?' + params)).json()
            for (const informe of ['resenas', 'casos_abiertos', 'casos_resueltos']) {
                const response = await call('/exportar?' + params + '&informe=' + informe)
                assert.equal(response.status, 200, await response.clone().text())
                const csv = await response.text()
                const expected = list.opiniones.filter((o: { caso: { estado: string } | null }) => informe === 'resenas' || (informe === 'casos_resueltos' ? o.caso?.estado === 'RESUELTA' : o.caso && !['RESUELTA', 'CERRADA_SIN_INTERVENCION'].includes(o.caso.estado)))
                const ids = csv.trim().split('\r\n').slice(1).map(line => line.split(',')[0].replaceAll('"', ''))
                assert.deepEqual(new Set(ids), new Set(expected.map((o: { id: string }) => o.id)))
                assert.doesNotMatch(csv, /contactoTelefono|tokenHash/)
            }
            const stats = await (await call('/resumen?' + params)).json()
            assert.equal(stats.kpis.total, list.total)
            const csvStats = await call('/exportar?' + params + '&informe=sucursales'); assert.equal(csvStats.status, 200)
            const statRows = (await csvStats.text()).trim().split('\r\n').slice(1)
            assert.equal(statRows.reduce((sum, row) => sum + Number(row.split(',')[1].replaceAll('"', '')), 0), list.total)
            const legacy = await call('/exportar?' + params + '&tipo=resenas'); assert.equal(legacy.status, 200)
            assert.equal(await legacy.text(), await (await call('/exportar?' + params + '&informe=resenas')).text())
            console.log(JSON.stringify({ filtro: index, resenas: list.total, csvCasosYResenas: true, estadisticas: true, compatibilidadLegacy: true }))
        }
        return
    }
    if (process.env.VOZ_6425_FASE === 'carreras') {
        const form = await prisma.vozFormularioVersion.findFirstOrThrow()
        for (let i = 0; i < (process.env.VOZ_6425_ANTES === 'true' ? 1 : 10); i++) {
            const a = await prisma.vozOportunidad.create({ data: { titulo: 'Carrera6425-A', creadaPorId: actor.id } })
            const b = await prisma.vozOportunidad.create({ data: { titulo: 'Carrera6425-B', creadaPorId: actor.id } })
            const opinion = await prisma.vozOpinion.create({ data: { tipo: 'LIBRE', formularioId: form.id, calificacion: 5 } })
            await prisma.vozOportunidadOpinion.create({ data: { oportunidadId: b.id, opinionId: opinion.id } })
            const action = await prisma.vozAccionOportunidad.create({ data: { oportunidadId: b.id, tipo: 'CORRECTIVA', descripcion: 'Acción conservada' } })
            const responses = await Promise.all([
                call('/oportunidades/' + a.id + '/consolidar', 'POST', { secundariaId: b.id, principalVersion: a.version, secundariaVersion: b.version, justificacion: 'Carrera HTTP' }),
                call('/oportunidades/' + b.id + '/consolidar', 'POST', { secundariaId: a.id, principalVersion: b.version, secundariaVersion: a.version, justificacion: 'Carrera HTTP' }),
            ])
            const statuses = responses.map(r => r.status).sort()
            const bodies = await Promise.all(responses.map(r => r.text()))
            assert.doesNotMatch(bodies.join(' '), /40P01|Prisma|SELECT|UPDATE|P2034/)
            if (process.env.VOZ_6425_ANTES !== 'true') assert.deepEqual(statuses, [200, 409])
            const rows = await prisma.vozOportunidad.findMany({ where: { id: { in: [a.id, b.id] } } })
            assert.equal(rows.filter(r => r.principalId === null).length, 1)
            const primary = rows.find(r => !r.principalId)!
            assert.equal(rows.find(r => r.principalId)!.principalId, primary.id)
            assert.equal(await prisma.vozEventoOportunidad.count({ where: { oportunidadId: { in: [a.id, b.id] } } }), 2)
            assert.equal(await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: primary.id, opinionId: opinion.id } }), 1)
            assert.equal((await prisma.vozAccionOportunidad.findUniqueOrThrow({ where: { id: action.id } })).oportunidadId, b.id)
            console.log(JSON.stringify({ carrera: i + 1, statuses, principales: 1, eventos: 2, evidenciasConservadas: true, accionesConservadas: true }))
        }
        return
    }
    await inicializarVozCliente(prisma)
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: { ...CONFIG_INICIAL, formularioLibreHabilitado: true, formularioVinculadoHabilitado: true } } })
    for (const [clave, valor] of [
        ['google-sheets:caja:config:v1', { activo: false, spreadsheetId: 'SINTETICO6425', hojas: [{ nombre: 'Pedidos_comunes', gid: '1' }] }],
        ['pedidos-online:excel:config:v1', { activo: false, spreadsheetId: 'SINTETICO6425', gid: '2' }],
    ] as const) await prisma.configuracionGlobal.upsert({ where: { clave }, create: { clave, valor: JSON.stringify(valor) }, update: { valor: JSON.stringify(valor) } })
    fs.writeFileSync('/work/6425-mode', 'ok')
    const order = 'HTTP6425-' + randomUUID()
    fs.writeFileSync('/work/6425-order', order)
    const search = await call('/invitaciones/pedidos', 'POST', { desde: '2026-12-01', hasta: '2026-12-31' })
    assert.equal(search.status, 200, await search.clone().text())
    const selected = (await search.json()).pedidos.find((p: { externalId: string }) => p.externalId === order)
    assert.ok(selected?.version && selected.vinculable)
    const data = { spreadsheetId: selected.spreadsheetId, hoja: selected.hoja, externalId: selected.externalId, version: selected.version }
    const noPermission = await prisma.empleado.create({ data: { nombre: 'Sin permiso6425', rol: 'OPERARIO' } })
    let rejectedToken = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { id: noPermission.id, rol: 'OPERARIO' } })
    const before = await prisma.vozInvitacion.count()
    assert.equal((await call('/invitaciones', 'POST', data, rejectedToken)).status, 403)
    assert.equal(await prisma.vozInvitacion.count(), before)
    const response = await call('/invitaciones', 'POST', data)
    assert.equal(response.status, 201, await response.clone().text())
    const emitted = await response.json()
    const invitation = await prisma.vozInvitacion.findUniqueOrThrow({ where: { id: emitted.invitacionId }, include: { pedidoExterno: true } })
    assert.equal(invitation.pedidoExterno.externalId, selected.externalId)
    assert.equal(invitation.pedidoExterno.canal, 'Online'); assert.equal(invitation.pedidoExterno.modalidad, 'DELIVERY')
    assert.ok(invitation.pedidoExterno.productos && invitation.pedidoExterno.huellaFuente && invitation.pedidoExterno.fotografiadoAt)
    assert.ok(invitation.venceAt > new Date()); assert.ok(invitation.tokenHash && !emitted.telefonoWhatsApp)
    assert.ok(await prisma.vozAuditoria.count({ where: { entidadId: invitation.id } }) > 0)
    const tokenPublico = new URL(emitted.enlace).pathname.split('/').at(-1)!
    const acceso = { tipo: 'invitacion', token: tokenPublico }
    const contextResponse = await call('/publico/contexto', 'POST', acceso)
    assert.equal(contextResponse.status, 200, await contextResponse.clone().text())
    const context = await contextResponse.json()
    const payload = { acceso, contextoFirmado: context.contextoFirmado, claveEnvio: randomUUID().replaceAll('-', ''), calificacion: 5, modalidad: 'DELIVERY', aspectos: {}, categorias: [], recompra: 'SI', contacto: { desea: false } }
    assert.equal((await call('/publico/enviar', 'POST', payload)).status, 200)
    assert.equal((await call('/publico/enviar', 'POST', payload)).status, 200)
    assert.equal((await call('/publico/enviar', 'POST', { ...payload, claveEnvio: randomUUID().replaceAll('-', '') })).status, 409)
    const saved = await prisma.vozOpinion.findUniqueOrThrow({ where: { invitacionId: invitation.id } })
    assert.equal(saved.pedidoExternoId, invitation.pedidoExternoId); assert.equal(saved.formularioId, invitation.formularioId)
    assert.ok((await prisma.vozInvitacion.findUniqueOrThrow({ where: { id: invitation.id } })).respondidaAt)
    await prisma.permisoEmpleado.create({ data: { empleadoId: noPermission.id, clave: 'permisoVozInvitaciones', permitido: true } })
    rejectedToken = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { id: noPermission.id, rol: 'OPERARIO', permisos: { permisoVozInvitaciones: true } } })
    assert.equal((await call('/invitaciones/pedidos', 'POST', { desde: '2026-12-01', hasta: '2026-12-31' }, rejectedToken)).status, 200)
    await prisma.permisoEmpleado.updateMany({ where: { empleadoId: noPermission.id }, data: { permitido: false } })
    assert.equal((await call('/invitaciones', 'POST', data, rejectedToken)).status, 403)
    console.log(JSON.stringify({ recorridoHttp: true, snapshot: true, auditoria: true, consumoUnico: true, idempotencia: true, atribucion: true, permisos: true }))
    const enlace = await prisma.vozEnlaceGeneral.create({ data: { codigo: randomUUID(), creadoPorId: actor.id } })
    for (const mode of ['parcial', 'total']) {
        fs.writeFileSync('/work/6425-mode', mode)
        const initial = await prisma.vozInvitacion.count()
        assert.equal((await call('/invitaciones', 'POST', data)).status, 503)
        assert.equal(await prisma.vozInvitacion.count(), initial)
        const freshSearch = await call('/invitaciones/pedidos', 'POST', { desde: '2026-12-01', hasta: '2026-12-31' })
        // La búsqueda puede usar caché, pero emitir siempre revalida en fresco.
        assert.ok([200, 503].includes(freshSearch.status))
        for (const publicAccess of [{ tipo: 'libre' }, { tipo: 'enlace', codigo: enlace.codigo }]) {
            const context = await (await call('/publico/contexto', 'POST', publicAccess)).json()
            const beforeOpinion = await prisma.vozOpinion.count()
            const sent = await call('/publico/enviar', 'POST', { ...payload, acceso: publicAccess, contextoFirmado: context.contextoFirmado, claveEnvio: randomUUID().replaceAll('-', '') })
            assert.equal(sent.status, 200, await sent.clone().text())
            assert.equal(await prisma.vozOpinion.count(), beforeOpinion + 1)
        }
        console.log(JSON.stringify({ mode, emisionHttp: 503, invitacionesNuevas: 0, libreHttp: 200, enlaceHttp: 200 }))
    }
    const calls = fs.readFileSync('/work/6425-fetch.jsonl', 'utf8').trim().split('\n').map(line => JSON.parse(line))
    assert.ok(calls.some(c => c.mode === 'parcial')); assert.ok(calls.some(c => c.mode === 'total'))
    console.log(JSON.stringify({ fetchInterceptadoEnServidor: true, lecturas: calls.length }))
}
main().catch(e => { console.error(e instanceof assert.AssertionError ? e.message : 'Verificación HTTP fallida'); process.exitCode = 1 }).finally(() => prisma.$disconnect())
