import { getToken } from 'next-auth/jwt'
import { NextRequest, NextResponse } from 'next/server'
import { getCrmCallbackUrl } from '@/lib/auth-redirects'

const PRODUCTION_SESSION_COOKIE = '__Secure-next-auth.session-token'

export async function proxy(request: NextRequest) {
  // El prototipo local queda navegable sin depender de una sesión del ERP.
  // En producción, el subdominio comparte la cookie firmada del dominio padre.
  if (process.env.NODE_ENV !== 'production') return NextResponse.next()

  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Autenticación del CRM no configurada' }, { status: 503 })
  }

  const token = await getToken({
    req: request,
    secret,
    cookieName: PRODUCTION_SESSION_COOKIE,
  })

  if (!token) {
    if (request.nextUrl.pathname.startsWith('/api/')) return NextResponse.json({ error: 'La sesión no es válida.' }, { status: 401 })
    const erpBaseUrl = process.env.ERP_BASE_URL || 'https://app.santacatalina.online'
    const loginUrl = new URL('/login', erpBaseUrl)
    loginUrl.searchParams.set('callbackUrl', getCrmCallbackUrl(request.url, process.env.CRM_BASE_URL))
    return NextResponse.redirect(loginUrl)
  }

  const permisos = token.permisos && typeof token.permisos === 'object'
    ? token.permisos as Record<string, unknown>
    : {}
  const tieneAcceso = token.rol === 'ADMIN'
    || permisos.permisoAtencion === true
    || permisos.permisoAtencionAdmin === true

  if (!tieneAcceso) {
    if (request.nextUrl.pathname.startsWith('/api/')) return NextResponse.json({ error: 'No tenés acceso al CRM de Atención.' }, { status: 403 })
    const erpBaseUrl = process.env.ERP_BASE_URL || 'https://app.santacatalina.online'
    return NextResponse.redirect(new URL('/?crm=sin-acceso', erpBaseUrl))
  }

  // Un JWT anterior puede conservar Atención después de activar solo lectura.
  try {
    const base = process.env.ERP_BASE_URL || 'https://app.santacatalina.online'
    const session = await fetch(new URL('/api/auth/session', base), {
      headers: { Cookie: request.cookies.getAll()
        .filter(c => c.name === PRODUCTION_SESSION_COOKIE || c.name.startsWith(PRODUCTION_SESSION_COOKIE + '.'))
        .map(c => c.name + '=' + c.value).join('; ') },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6000),
    })
    if (!session.ok) throw Error()
    const { user } = await session.json()
    if (!user?.id || user.id !== token.id || user.supervision?.activo !== false ||
        (user.rol !== 'ADMIN' && !user.permisos?.permisoAtencion && !user.permisos?.permisoAtencionAdmin)) {
      return NextResponse.json({ error: 'Acceso al CRM restringido' }, { status: 403 })
    }
  } catch {
    return NextResponse.json({ error: 'No se pudo validar la sesión del ERP' }, { status: 503 })
  }
  const response = NextResponse.next()
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'same-origin')
  return response
}

export const config = {
  matcher: ['/((?!api/health|api/webhooks|_next/static|_next/image|favicon.ico).*)'],
}
