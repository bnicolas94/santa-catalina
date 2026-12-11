import QRCode from 'qrcode'
import { PNG } from 'pngjs'

export const opcionesQr = { errorCorrectionLevel: 'M', width: 1200, margin: 4 } as const
export const pngQr = (url: string) => QRCode.toBuffer(url, opcionesQr)
export const svgQr = (url: string) => QRCode.toString(url, { ...opcionesQr, type: 'svg' })

const glifo: Record<string, string[]> = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '11110', '10001', '10001', '10001', '11110'],
    C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'], D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'], O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
}

export async function pngQrLocal(url: string) {
    const qr = PNG.sync.read(await pngQr(url))
    const banner = 112, out = new PNG({ width: qr.width, height: qr.height + banner })
    PNG.bitblt(qr, out, 0, 0, qr.width, qr.height, 0, banner)
    for (let y = 0; y < banner; y++) for (let x = 0; x < out.width; x++) {
        const i = (y * out.width + x) * 4
        out.data[i] = 255; out.data[i + 1] = 250; out.data[i + 2] = 238; out.data[i + 3] = 255
    }
    const texto = 'PRUEBA - NO DISTRIBUIR', escala = 4, ancho = [...texto].reduce((s, c) => s + (c === ' ' ? 8 : 6) * escala, 0)
    let cursor = Math.max(0, Math.floor((out.width - ancho) / 2))
    for (const caracter of texto) {
        const mapa = glifo[caracter]
        if (mapa) for (let y = 0; y < mapa.length; y++) for (let x = 0; x < mapa[y].length; x++) if (mapa[y][x] === '1')
            for (let dy = 0; dy < escala; dy++) for (let dx = 0; dx < escala; dx++) {
                const px = cursor + x * escala + dx, py = 24 + y * escala + dy, i = (py * out.width + px) * 4
                out.data[i] = 161; out.data[i + 1] = 19; out.data[i + 2] = 40; out.data[i + 3] = 255
            }
        cursor += (caracter === ' ' ? 8 : 6) * escala
    }
    return PNG.sync.write(out)
}

export async function svgQrLocal(url: string) {
    const svg = await svgQr(url)
    const contenido = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'))
    const viewBox = svg.match(/\bviewBox="([^"]+)"/)?.[1]
    if (!viewBox) throw new Error('El QR SVG no contiene un viewBox válido')

    // El QR generado usa coordenadas de módulos (p. ej. 37×37), no píxeles.
    // Mantener su viewBox en un SVG anidado hace que el navegador aplique el
    // escalado al área completa sin alterar proporciones ni margen de seguridad.
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1312" viewBox="0 0 1200 1312"><rect width="1200" height="112" fill="#fdfbee"/><text x="600" y="68" text-anchor="middle" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="#a31328">PRUEBA — NO DISTRIBUIR</text><g transform="translate(0 112)"><svg width="1200" height="1200" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">${contenido}</svg></g></svg>`
}
