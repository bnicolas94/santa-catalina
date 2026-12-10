import { isIP } from 'node:net'

// Railway documenta X-Real-IP como la IP que entrega su proxy público.
// X-Forwarded-For puede contener valores aportados por el cliente.
export function ipPublica(headers: Headers, railway = Boolean(process.env.RAILWAY_ENVIRONMENT_ID)): string {
    const valor = railway ? headers.get('x-real-ip') : headers.get('x-real-ip') ?? headers.get('x-forwarded-for')?.split(',').at(-1)
    const ip = valor?.trim() ?? ''
    return isIP(ip) ? ip : 'desconocida'
}
