import assert from 'node:assert/strict'
import sharp from 'sharp'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { urlEnlaceGeneral } from '../lib/voz-cliente/enlaces-generales'
import { pngQr, svgQr } from '../lib/voz-cliente/enlaces-qr'

async function main() {
    assert.equal(process.env.NODE_ENV, 'production')
    assert.equal(process.env.VOZ_LOCAL_QR, 'false')
    const url = urlEnlaceGeneral('LINUX6423-SINTETICO', 'https://app.santacatalina.online')
    assert.equal(url, 'https://app.santacatalina.online/opinion/e/LINUX6423-SINTETICO')
    assert.equal(urlEnlaceGeneral('LINUX6423-SINTETICO', 'http://192.168.1.10'), null)
    assert.equal(urlEnlaceGeneral('LINUX6423-SINTETICO', 'http://127.0.0.1'), null)
    for (const [format, buffer] of [
        ['PNG', await pngQr(url!)],
        ['SVG rasterizado', await sharp(Buffer.from(await svgQr(url!))).png().toBuffer()],
    ] as const) {
        const image = PNG.sync.read(buffer)
        assert.equal(jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data, url)
        console.log(JSON.stringify({ format, decoded: true, width: image.width, height: image.height }))
    }
    console.log(JSON.stringify({ canonicalHttps: true, privateHttpRejected: true }))
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
