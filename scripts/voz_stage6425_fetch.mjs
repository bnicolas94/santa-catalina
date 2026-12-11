// Preload exclusivo del runner de pruebas. Nunca se importa desde la aplicación.
import assert from 'node:assert/strict'
import fs from 'node:fs'
assert.equal(process.platform, 'linux')
const db = new URL(process.env.DATABASE_URL)
assert.equal(db.hostname, 'host.docker.internal'); assert.equal(db.port, '55433'); assert.equal(db.pathname, '/voz_stage6423_linux')
const original = globalThis.fetch
globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input : input.url)
    if (url.hostname === 'docs.google.com') {
        assert.ok(url.pathname.includes('/SINTETICO6425/'), 'Se bloqueó un spreadsheet ajeno al fixture')
        const mode = fs.readFileSync('/work/6425-mode', 'utf8').trim()
        fs.appendFileSync('/work/6425-fetch.jsonl', JSON.stringify({ mode, gid: url.searchParams.get('gid') }) + '\n')
        if (mode === 'total' || (mode === 'parcial' && url.searchParams.get('gid') === '2')) return new Response('Fuente sintética indisponible', { status: 503 })
        const order = fs.readFileSync('/work/6425-order', 'utf8').trim()
        const body = url.searchParams.get('gid') === '1'
            ? 'ID,Fecha/Hora,Fecha Entrega,Modalidad,Canal,Producto,Cantidad,Estado\n'
            : `ID,Fecha/Hora,Fecha Entrega,Modalidad,Canal,Producto,Cantidad,Estado\n${order},11/12/2026 10:00,11/12/2026,Delivery,Online,Paquete sintético,1,Entregado\n`
        return new Response(body, { status: 200 })
    }
    assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname), 'Red externa bloqueada por el runner')
    return original(input, init)
}
