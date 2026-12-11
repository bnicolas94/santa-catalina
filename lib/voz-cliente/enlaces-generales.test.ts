import assert from 'node:assert/strict'
import test from 'node:test'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import sharp from 'sharp'
import { canAccessPath } from '@/lib/access-control'
import { urlEnlaceGeneral } from './enlaces-generales'
import { pngQr, pngQrLocal, svgQr, svgQrLocal } from './enlaces-qr'

test('solo usa el origen público configurado y el QR PNG decodifica la URL exacta', async () => {
    const codigo = 'f'.repeat(64)
    const url = urlEnlaceGeneral(codigo, 'https://opiniones.example.com')!
    assert.equal(url, 'https://opiniones.example.com/opinion/e/' + codigo)
    for (const base of ['', 'https://localhost', 'http://opiniones.example.com', 'https://opiniones.example.com/subruta']) {
        assert.equal(urlEnlaceGeneral(codigo, base), null)
    }
    const png = PNG.sync.read(await pngQr(url))
    assert.equal(png.width, 1200)
    const pixeles = new Uint8ClampedArray(png.data)
    assert.equal(jsQR(pixeles, png.width, png.height)?.data, url)
    assert.match(await svgQr(url), /<svg/)
})
test('permite QR local explícito sólo fuera de producción y en redes privadas', () => {
    const previoEntorno = process.env.NODE_ENV
    const previoLocal = process.env.VOZ_LOCAL_QR
    const entorno = process.env as Record<string, string | undefined>
    try {
        entorno.NODE_ENV = 'development'
        process.env.VOZ_LOCAL_QR = 'true'
        assert.equal(urlEnlaceGeneral('LOCAL-63', 'http://127.0.0.1:3000'), 'http://127.0.0.1:3000/opinion/e/LOCAL-63')
        assert.equal(urlEnlaceGeneral('LOCAL-63', 'http://192.168.1.20:3000'), 'http://192.168.1.20:3000/opinion/e/LOCAL-63')
        assert.equal(urlEnlaceGeneral('LOCAL-63', 'http://public.example.com'), null)
        entorno.NODE_ENV = 'production'
        assert.equal(urlEnlaceGeneral('LOCAL-63', 'http://127.0.0.1:3000'), null)
    } finally {
        if (previoEntorno === undefined) delete entorno.NODE_ENV
        else entorno.NODE_ENV = previoEntorno
        if (previoLocal === undefined) delete process.env.VOZ_LOCAL_QR
        else process.env.VOZ_LOCAL_QR = previoLocal
    }
})
test('los QR locales conservan decodificación y advierten fuera del área QR', async () => {
    const url = 'http://127.0.0.1:3000/opinion/e/LOCAL-63'
    const png = PNG.sync.read(await pngQrLocal(url))
    assert.equal(png.width, 1200)
    assert.equal(png.height, 1312)
    assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data, url)
    assert.match(await svgQrLocal(url), /PRUEBA — NO DISTRIBUIR/)
    const svg = await svgQrLocal(url)
    assert.match(svg, /transform="translate\(0 112\)"/)
    assert.match(svg, /<svg width="1200" height="1200" viewBox="0 0 37 37" preserveAspectRatio="xMidYMid meet">/)
    const rasterizado = PNG.sync.read(await sharp(Buffer.from(svg)).png().toBuffer())
    assert.equal(rasterizado.width, 1200)
    assert.equal(rasterizado.height, 1312)
    assert.equal(jsQR(new Uint8ClampedArray(rasterizado.data), rasterizado.width, rasterizado.height)?.data, url)
})
test('administración y QR requieren Gestión de invitaciones', () => {
    for (const ruta of ['/api/voz-cliente/invitaciones/enlaces', '/api/voz-cliente/invitaciones/enlaces/qr']) {
        assert.equal(canAccessPath(ruta, { rol: 'OPERARIO', permisos: { permisoVozVer: true } }), false)
        assert.equal(canAccessPath(ruta, { rol: 'OPERARIO', permisos: { permisoVozInvitaciones: true } }), true)
    }
})
