import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { encode } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'
const u = new URL(process.env.DATABASE_URL ?? '')
assert.ok(['127.0.0.1', 'host.docker.internal'].includes(u.hostname)); assert.equal(u.port, '55433'); assert.equal(u.pathname, '/voz_stage6423_linux')
const base = 'http://127.0.0.1:3183/api/voz-cliente'
const actor = randomUUID()
async function session(permission: string) {
    const e = await prisma.empleado.create({ data: { nombre: 'HTTP sintético', rol: 'OPERARIO', activo: true } })
    await prisma.permisoEmpleado.create({ data: { empleadoId: e.id, clave: permission, permitido: true } })
    return { id: e.id, token: await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { id: e.id, rol: 'OPERARIO', permisos: { [permission]: true } } }) }
}
async function call(path: string, token: string, method = 'GET', data?: unknown) {
    return fetch(base + path, { method, headers: { Cookie: '__Secure-next-auth.session-token=' + token, 'Content-Type': 'application/json' }, ...(data ? { body: JSON.stringify(data) } : {}) })
}
async function main() {
    const ver = await session('permisoVozVer'), casos = await session('permisoVozCasos'), oportunidades = await session('permisoVozOportunidades'), config = await session('permisoVozConfiguracion'), gestor = await session('permisoVozInvitaciones')
    if (process.env.VOZ_HTTP_SOLO_LECTURAS === 'true') {
        const op = await prisma.vozOportunidad.findFirstOrThrow()
        for (const [path, granted, denied] of [
            ['/metadatos', ver, gestor], ['/oportunidades/resumen', oportunidades, ver],
            ['/oportunidades/buscar-opiniones?q=prueba', oportunidades, ver], ['/oportunidades/' + op.id, oportunidades, ver], ['/recurrencias', oportunidades, ver],
        ] as const) {
            assert.equal((await call(path, denied.token)).status, 403, path)
            const response = await call(path, granted.token); assert.equal(response.status, 200, path); assert.ok(await response.json())
            console.log(JSON.stringify({ path, denied: 403, success: 200 }))
        }
        return
    }
    async function write(path: string, permission: { id: string; token: string }, method: string, data: unknown, count: () => Promise<number>) {
        const before = await count()
        const denied = await call(path, permission === ver ? gestor.token : ver.token, method, data)
        assert.equal(denied.status, 403, path); assert.equal(await count(), before)
        const success = await call(path, permission.token, method, data)
        const body = await success.json(); assert.ok(success.ok, JSON.stringify({ path, status: success.status, body }))
        const after = await count(); assert.ok(after > before, path)
        console.log(JSON.stringify({ path, method, denied: 403, success: success.status, before, after }))
        return body
    }
    const form = await prisma.vozFormularioVersion.findFirstOrThrow({ orderBy: { numero: 'desc' } })
    const op = await prisma.vozOpinion.create({ data: { tipo: 'LIBRE', formularioId: form.id, calificacion: 5, deseaContacto: true, contactoNombre: 'SINTETICO-PRIVADO', contactoTelefono: 'SINTETICO-TELEFONO' } })
    const detail = '/opiniones/' + op.id
    assert.equal((await (await call(detail, ver.token)).json()).contactoTelefono, null)
    assert.equal((await (await call(detail, casos.token)).json()).contactoTelefono, 'SINTETICO-TELEFONO')
    await prisma.vozOpinion.update({ where: { id: op.id }, data: { deseaContacto: false } })
    assert.equal((await (await call(detail, casos.token)).json()).contactoTelefono, null)
    console.log(JSON.stringify({ scenario: 'privacidad_permiso_y_consentimiento', ok: true }))
    await write(detail + '/revision', casos, 'POST', {}, () => prisma.vozAuditoria.count({ where: { entidadId: op.id } }))
    const caso = await write('/casos', casos, 'POST', { opinionId: op.id }, () => prisma.vozCaso.count())
    await write('/casos/' + caso.id, casos, 'PATCH', { version: caso.version, observacionInterna: 'Prueba HTTP' }, () => prisma.vozEventoCaso.count())
    await write('/casos/' + caso.id + '/compensaciones', casos, 'POST', { version: caso.version + 1, tipo: 'OTRA', estado: 'OFRECIDA', descripcion: 'Prueba sin dinero' }, () => prisma.vozCompensacion.count())
    const opportunity = await write('/oportunidades', oportunidades, 'POST', { titulo: actor }, () => prisma.vozOportunidad.count())
    await write('/oportunidades/' + opportunity.id + '/acciones', oportunidades, 'POST', { version: opportunity.version, tipo: 'CORRECTIVA', descripcion: 'Acción sintética', estado: 'PENDIENTE' }, () => prisma.vozAccionOportunidad.count())
    await write('/invitaciones/enlaces', gestor, 'POST', { nombre: actor, activo: true, origen: 'INSTITUCIONAL' }, () => prisma.vozEnlaceGeneral.count())
    const current = await prisma.vozConfiguracion.findUniqueOrThrow({ where: { clave: 'general' } })
    await write('/configuracion', config, 'PATCH', { version: current.version, valor: current.valor }, () => prisma.vozAuditoria.count({ where: { entidad: 'CONFIGURACION' } }))
    const published = await (await call('/formularios', config.token)).json()
    const publication = { preguntas: published.preguntas.map((p: Record<string, unknown>) => ({ codigo: p.codigo, texto: p.texto, tipo: p.tipo, orden: p.orden, obligatoria: p.obligatoria, activa: p.activa, opciones: p.opciones, condiciones: p.condiciones })), categorias: published.categorias.map((c: Record<string, unknown>) => ({ codigo: c.codigo, nombre: c.nombre, orden: c.orden, activa: c.activa, padreCodigo: published.categorias.find((p: Record<string, unknown>) => p.id === c.padreId)?.codigo ?? null })) }
    await write('/formularios', config, 'POST', publication, () => prisma.vozFormularioVersion.count())
    await write('/recurrencias', oportunidades, 'POST', {}, () => prisma.vozEjecucionRecurrencia.count())
    const diary = '/oportunidades/' + opportunity.id + '/diario'
    assert.equal((await call(diary, oportunidades.token)).status, 403)
    await prisma.permisoEmpleado.create({ data: { empleadoId: oportunidades.id, clave: 'permisoDiarioErrores', permitido: true } })
    assert.equal((await call(diary, oportunidades.token)).status, 200)
    const area = await prisma.areaError.create({ data: { nombre: actor, clave: actor } })
    const registro = await prisma.registroError.create({ data: { fecha: '2026-12-11', areaId: area.id, error: 'Sintético', responsable: 'Prueba', creadoPorId: oportunidades.id, creadoPorNombre: 'Prueba' } })
    const diaryData = { version: opportunity.version + 1, registroId: registro.id, confirmado: true, justificacion: 'Prueba' }
    const initial = await prisma.vozOportunidadError.count({ where: { oportunidadId: opportunity.id } })
    assert.equal((await call(diary, ver.token, 'POST', diaryData)).status, 403)
    assert.equal(await prisma.vozOportunidadError.count({ where: { oportunidadId: opportunity.id } }), initial)
    const linked = await call(diary, oportunidades.token, 'POST', diaryData); assert.equal(linked.status, 201, await linked.clone().text())
    assert.equal(await prisma.vozOportunidadError.count({ where: { oportunidadId: opportunity.id } }), initial + 1)
    console.log(JSON.stringify({ scenario: 'diario_conjunto_escritura', before: initial, after: initial + 1 }))
    const version = async () => (await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: opportunity.id } })).version
    await write('/oportunidades/' + opportunity.id, oportunidades, 'PATCH', { version: await version(), titulo: actor + '-edit' }, () => prisma.vozEventoOportunidad.count())
    await write('/oportunidades/' + opportunity.id + '/evidencias', oportunidades, 'POST', { version: await version(), accion: 'VINCULAR', opinionIds: [op.id], justificacion: 'Prueba HTTP' }, () => prisma.vozOportunidadOpinion.count())
    await write('/oportunidades/' + opportunity.id + '/evaluaciones', oportunidades, 'POST', { version: await version(), anteriorDesde: '2026-11-01', anteriorHasta: '2026-11-01', posteriorDesde: '2026-11-03', posteriorHasta: '2026-11-03', intervencion: '2026-11-02', indicador: 'Prueba', conclusion: 'Sintética', resultado: 'EVIDENCIA_INSUFICIENTE' }, () => prisma.vozEvaluacionOportunidad.count())
    const secondary = await prisma.vozOportunidad.create({ data: { titulo: actor, creadaPorId: oportunidades.id } })
    await write('/oportunidades/' + opportunity.id + '/consolidar', oportunidades, 'POST', { principalVersion: await version(), secundariaVersion: secondary.version, secundariaId: secondary.id, justificacion: 'Prueba HTTP' }, () => prisma.vozEventoOportunidad.count())
    const pedido = await prisma.vozPedidoExterno.create({ data: { spreadsheetId: 'sintetico6424', hoja: 'Prueba', externalId: actor } })
    const invitation = await prisma.vozInvitacion.create({ data: { pedidoExternoId: pedido.id, formularioId: form.id, creadaPorId: gestor.id, tokenHash: randomUUID(), venceAt: new Date(Date.now() + 3600000) } })
    await write('/invitaciones', gestor, 'PATCH', { id: invitation.id, accion: 'MARCAR_ENVIADA' }, () => prisma.vozAuditoria.count({ where: { entidadId: invitation.id } }))
    await write('/invitaciones', gestor, 'PATCH', { id: invitation.id, accion: 'REVOCAR', motivo: 'Prueba HTTP' }, () => prisma.vozAuditoria.count({ where: { entidadId: invitation.id } }))
    await prisma.permisoEmpleado.updateMany({ where: { empleadoId: gestor.id }, data: { permitido: false } })
    const count = await prisma.vozEnlaceGeneral.count()
    assert.equal((await call('/invitaciones/enlaces', gestor.token, 'POST', { nombre: actor, activo: true, origen: 'INSTITUCIONAL' })).status, 403)
    assert.equal(await prisma.vozEnlaceGeneral.count(), count)
    console.log(JSON.stringify({ scenario: 'revocacion_sesion_vigente_sin_escritura', ok: true }))
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
