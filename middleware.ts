import { withAuth } from 'next-auth/middleware'
import { prisma } from '@/lib/prisma'
import { claveSupervisor, consultaSegura } from '@/lib/supervision'
import { NextResponse } from 'next/server'
import { canAccessPath, type PermissionKey } from '@/lib/access-control'
import { COOKIE_SESION_PRODUCCION } from '@/lib/auth/cookies'

const esProduccion = process.env.NODE_ENV === 'production'

export default withAuth(
    async function middleware(req) {
        const token = req.nextauth.token
        const hostname = req.headers.get('host') || ''
        const url = req.nextUrl.clone()
        const pathname = url.pathname
        let authorizationPathname = pathname
        let shouldRewrite = false

        // 0. Lógica de Subdominio para Empleados
        // Si entran por empleados.santacatalina.online, reescribimos internamente a /empleados
        if (hostname.includes('empleados.')) {
            // Si ya empieza con /empleados (porque el link lo tiene), lo dejamos pasar
            // Si es /, lo mandamos a /empleados internamente
            if (pathname === '/') {
                const permisoPersonal = (token?.permisos as Partial<Record<PermissionKey, boolean>> | undefined)?.permisoPersonal === true
                url.pathname = token?.fichadoRemotoHabilitado === true && token?.rol !== 'ADMIN' && !permisoPersonal
                    ? '/mi-fichado'
                    : '/empleados'
                authorizationPathname = url.pathname
                shouldRewrite = true
            }
            // Si es /123, lo mandamos a /empleados/123 internamente
            else if (!pathname.startsWith('/empleados') && !pathname.startsWith('/mi-fichado') && !pathname.startsWith('/api') && !pathname.startsWith('/_next')) {
                url.pathname = `/empleados${pathname}`
                authorizationPathname = url.pathname
                shouldRewrite = true
            }
        }

        const isApiRequest = pathname.startsWith('/api/')

        if (!token) {
            if (isApiRequest) {
                return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
            }
            const login = new URL('/login', req.url)
            login.searchParams.set('callbackUrl', pathname)
            return NextResponse.redirect(login)
        }

        if (!token.id) return NextResponse.json({ error: 'Sesión inválida' }, { status: 401 })
        try {
            const actual = await prisma.empleado.findUnique({
                where: { id: String(token.id) },
                select: { activo: true, permisosIndividuales: {
                    where: { clave: claveSupervisor, permitido: true }, select: { clave: true },
                } },
            })
            if (!actual?.activo) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 })
            if (actual.permisosIndividuales.length) {
                if (consultaSegura(pathname, req.method)) return NextResponse.next()
                if (!isApiRequest && req.method === 'GET') return NextResponse.redirect(new URL('/supervision', req.url))
                return NextResponse.json({ error: 'Solo lectura' }, { status: 403 })
            }
        } catch {
            return NextResponse.json({ error: 'No se pudo verificar el acceso' }, { status: 503 })
        }

        const accessToken = {
            rol: typeof token.rol === 'string' ? token.rol : null,
            ubicacionTipo: typeof token.ubicacionTipo === 'string' ? token.ubicacionTipo : null,
            permisos: token.permisos && typeof token.permisos === 'object'
                ? token.permisos as Partial<Record<PermissionKey, boolean>>
                : null,
        }

        if (!canAccessPath(authorizationPathname, accessToken)) {
            if (isApiRequest) {
                return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
            }
            return NextResponse.redirect(new URL('/', req.url))
        }

        // Los enlaces históricos por entrega abren ahora la constancia única del trabajador.
        if (/^\/empleados\/[^/]+\/uniformes\/imprimir\/[^/]+$/.test(authorizationPathname)) {
            url.pathname = authorizationPathname.replace(/\/[^/]+$/, '')
            return NextResponse.redirect(url)
        }

        return shouldRewrite ? NextResponse.rewrite(url) : NextResponse.next()
    },
    {
        // Debe coincidir con authOptions: de lo contrario el middleware no
        // encuentra la sesión compartida entre los dos subdominios.
        cookies: esProduccion
            ? { sessionToken: { name: COOKIE_SESION_PRODUCCION } }
            : undefined,
        callbacks: {
            // La respuesta 401 de las API se genera arriba en lugar de redirigir a HTML.
            authorized: () => true,
        },
    }
)

export const config = {
    runtime: 'nodejs',
    matcher: [
        '/((?!api/auth|api/webhooks|api/cron|api/pedidos-online-excel/device|api/prueba/|prueba/|api/evaluacion/|evaluacion/|api/voz-cliente/publico/|opinion(?:/|$)|office-pedidos/|_next/static|_next/image|favicon.ico|images|fonts|login).*)',
    ],
}
