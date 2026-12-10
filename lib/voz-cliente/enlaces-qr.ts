import QRCode from 'qrcode'

export const opcionesQr = { errorCorrectionLevel: 'M', width: 1200, margin: 4 } as const
export const pngQr = (url: string) => QRCode.toBuffer(url, opcionesQr)
export const svgQr = (url: string) => QRCode.toString(url, { ...opcionesQr, type: 'svg' })
