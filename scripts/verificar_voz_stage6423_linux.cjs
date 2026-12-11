// Ensayo exclusivo dentro del contenedor Linux y base sintética autorizada.
const assert = require('node:assert/strict')
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const url = new URL(process.env.DATABASE_URL)
assert.equal(url.hostname, 'host.docker.internal')
assert.equal(url.port, '55433')
assert.equal(url.pathname, '/voz_stage6423_linux')
const prisma = new PrismaClient()
const email = 'linux6423@local.test'
const password = 'LinuxSynthetic6423!'
const cookies = new Map()
async function request(path, options = {}) {
    const response = await fetch('http://127.0.0.1:3183' + path, { ...options, redirect: 'manual', headers: { ...options.headers, cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; ') } })
    for (const cookie of response.headers.getSetCookie()) { const value = cookie.split(';')[0]; const i = value.indexOf('='); cookies.set(value.slice(0, i), value.slice(i + 1)) }
    return response
}
async function main() {
    await prisma.empleado.upsert({ where: { email }, update: {}, create: { id: 'linux6423-admin', nombre: 'Administrador sintético Linux', email, password: await bcrypt.hash(password, 10), rol: 'ADMIN', activo: true } })
    await prisma.vozEnlaceGeneral.upsert({ where: { codigo: 'LINUX6423-SINTETICO' }, update: {}, create: { codigo: 'LINUX6423-SINTETICO', creadoPorId: 'linux6423-admin', activo: true } })
    const links = await prisma.vozEnlaceGeneral.findMany({ where: { codigo: 'LINUX6423-SINTETICO' } })
    assert.equal(links.length, 1)
    console.log(JSON.stringify({ scenario: 'enlace_existente_cliente_prisma', success: true }))
    const csrf = await (await request('/api/auth/csrf')).json()
    await request('/api/auth/callback/credentials', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ csrfToken: csrf.csrfToken, email, password, callbackUrl: 'http://localhost:3183', json: 'true' }) })
    const session = await (await request('/api/auth/session')).json()
    assert.equal(session.user?.email, email)
    console.log(JSON.stringify({ scenario: 'autenticacion_real', success: true }))
    for (const path of ['/api/dashboard', '/api/pedidos?limit=1', '/api/lotes', '/api/stock-producto', '/api/voz-cliente/resumen', '/api/voz-cliente/configuracion']) {
        const response = await request(path)
        const body = await response.json()
        assert.equal(response.status, 200, path)
        assert.ok(body && typeof body === 'object', path)
        console.log(JSON.stringify({ path, status: response.status, keys: Object.keys(body).slice(0, 8) }))
    }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 }).finally(() => prisma.$disconnect())
