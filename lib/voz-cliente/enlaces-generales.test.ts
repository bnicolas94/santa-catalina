import assert from 'node:assert/strict'
import test from 'node:test'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { canAccessPath } from '@/lib/access-control'
import { urlEnlaceGeneral } from './enlaces-generales'
import { pngQr, svgQr } from './enlaces-qr'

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
test('administración y QR requieren Gestión de invitaciones', () => {
    for (const ruta of ['/api/voz-cliente/invitaciones/enlaces', '/api/voz-cliente/invitaciones/enlaces/qr']) {
        assert.equal(canAccessPath(ruta, { rol: 'OPERARIO', permisos: { permisoVozVer: true } }), false)
        assert.equal(canAccessPath(ruta, { rol: 'OPERARIO', permisos: { permisoVozInvitaciones: true } }), true)
    }
})
