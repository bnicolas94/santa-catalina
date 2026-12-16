import { NextAuthOptions } from 'next-auth'
import type { RolEmpleado } from '@prisma/client'
import CredentialsProvider from 'next-auth/providers/credentials'
import { prisma } from './prisma'
import { perfil, type Supervision } from './supervision'
import bcrypt from 'bcryptjs'
import { aplicarAccesosOperativos, permisosDesdeRol } from './auth/permisosRol'
import { aplicarPermisosIndividuales, type PermisoEmpleadoPersistido } from './auth/permisosEmpleado'
import { COOKIE_SESION_PRODUCCION, DOMINIO_COOKIE_PRODUCCION } from './auth/cookies'

const esProduccion = process.env.NODE_ENV === 'production'

type UsuarioAutenticado = {
    supervision?: Supervision
    id?: string
    rol?: string
    ubicacionId?: string | null
    ubicacionTipo?: string | null
    permisos?: ReturnType<typeof permisosDesdeRol>
    fichadoRemotoHabilitado?: boolean
    cajasPermitidas?: string[] | null
}

type RolAsignado = RolEmpleado & {
    cajasPermitidas: Array<{ caja: { tipo: string } }>
}

async function resolverRolAsignado(
    rolRelacionado: RolAsignado | null,
    nombreRolLegado: string,
): Promise<RolAsignado | null> {
    if (rolRelacionado) return rolRelacionado

    // Algunas cuentas anteriores al vínculo por rolId conservan únicamente el
    // nombre del tipo. Resolverlo evita que caigan en los permisos heredados
    // antiguos aunque todavía no se haya vuelto a guardar su ficha.
    return prisma.rolEmpleado.findFirst({
        where: {
            nombre: {
                equals: nombreRolLegado,
                mode: 'insensitive',
            },
        },
        include: { cajasPermitidas: { include: { caja: { select: { tipo: true } } } } },
    })
}

function cajasPermitidasDesdeRol(rol: RolAsignado | null): string[] | null {
    if (!rol?.limitarCajas) return null
    return rol.cajasPermitidas.map(vinculo => vinculo.caja.tipo)
}

function resolverPermisosEfectivos(
    rolAsignado: RolAsignado | null,
    rolLegado: string,
    permisosIndividuales: PermisoEmpleadoPersistido[],
    ubicacionTipo: string | null | undefined,
) {
    const permisosRol = permisosDesdeRol(rolAsignado)
    const conExcepciones = (rolAsignado?.nombre || rolLegado).toUpperCase() === 'ADMIN'
        ? permisosRol
        : aplicarPermisosIndividuales(permisosRol, permisosIndividuales)
    return aplicarAccesosOperativos(conExcepciones, ubicacionTipo)
}

export const authOptions: NextAuthOptions = {
    // La aplicación opera en app.santacatalina.online y en
    // empleados.santacatalina.online. Una cookie limitada al host dejaba una
    // sesión distinta en cada módulo y podía mostrar permisos antiguos.
    useSecureCookies: esProduccion,
    cookies: esProduccion
        ? {
            sessionToken: {
                name: COOKIE_SESION_PRODUCCION,
                options: {
                    httpOnly: true,
                    sameSite: 'lax',
                    path: '/',
                    secure: true,
                    domain: DOMINIO_COOKIE_PRODUCCION,
                },
            },
        }
        : undefined,
    providers: [
        CredentialsProvider({
            name: 'Credenciales',
            credentials: {
                email: { label: 'Email', type: 'email' },
                password: { label: 'Contraseña', type: 'password' },
            },
            async authorize(credentials) {
                if (!credentials?.email || !credentials?.password) {
                    throw new Error('Email y contraseña son requeridos')
                }

                const empleado = await prisma.empleado.findUnique({
                    where: { email: credentials.email },
                    include: { 
                        rolRel: { include: { cajasPermitidas: { include: { caja: { select: { tipo: true } } } } } },
                        ubicacion: true,
                        permisosIndividuales: { select: { clave: true, permitido: true } },
                    }
                })

                if (!empleado || !empleado.activo) {
                    throw new Error('Credenciales inválidas')
                }

                if (!empleado.password) {
                    throw new Error('Esta cuenta no tiene acceso al sistema web')
                }

                const isPasswordValid = await bcrypt.compare(
                    credentials.password,
                    empleado.password
                )

                if (!isPasswordValid) {
                    throw new Error('Credenciales inválidas')
                }

                const rolAsignado = await resolverRolAsignado(empleado.rolRel, empleado.rol)

                return {
                    id: empleado.id,
                    name: empleado.nombre,
                    email: empleado.email,
                    rol: rolAsignado?.nombre || empleado.rol,
                    supervision: perfil(empleado.permisosIndividuales),
                    ubicacionId: empleado.ubicacionId,
                    ubicacionTipo: empleado.ubicacion?.tipo || null,
                    fichadoRemotoHabilitado: empleado.fichadoRemotoHabilitado,
                    cajasPermitidas: cajasPermitidasDesdeRol(rolAsignado),
                    permisos: resolverPermisosEfectivos(
                        rolAsignado,
                        empleado.rol,
                        empleado.permisosIndividuales,
                        empleado.ubicacion?.tipo,
                    ),
                }
            },
        }),
    ],
    callbacks: {
        async jwt({ token, user }) {
            if (user) {
                const usuario = user as UsuarioAutenticado
                token.id = user.id
                token.supervision = usuario.supervision
                token.rol = usuario.rol
                token.ubicacionId = usuario.ubicacionId
                token.ubicacionTipo = usuario.ubicacionTipo
                token.permisos = usuario.permisos
                token.fichadoRemotoHabilitado = usuario.fichadoRemotoHabilitado
                token.cajasPermitidas = usuario.cajasPermitidas
            } else if (token.id) {
                // La sesión JWT puede sobrevivir a un cambio de rol. Volvemos a
                // leer la asignación para que los accesos marcados se apliquen
                // sin obligar al usuario a borrar cookies o autenticarse de cero.
                token.supervision = undefined
                try {
                    const empleadoActual = await prisma.empleado.findUnique({
                        where: { id: String(token.id) },
                        select: {
                            activo: true,
                            fichadoRemotoHabilitado: true,
                            rol: true,
                            ubicacionId: true,
                            ubicacion: { select: { tipo: true } },
                            rolRel: { include: { cajasPermitidas: { include: { caja: { select: { tipo: true } } } } } },
                            permisosIndividuales: { select: { clave: true, permitido: true } },
                        },
                    })
                    if (empleadoActual?.activo) {
                        const rolAsignado = await resolverRolAsignado(
                            empleadoActual.rolRel,
                            empleadoActual.rol,
                        )
                        token.rol = rolAsignado?.nombre || empleadoActual.rol
                        token.fichadoRemotoHabilitado = empleadoActual.fichadoRemotoHabilitado
                        token.ubicacionId = empleadoActual.ubicacionId
                        token.ubicacionTipo = empleadoActual.ubicacion?.tipo || null
                        token.cajasPermitidas = cajasPermitidasDesdeRol(rolAsignado)
                        token.permisos = resolverPermisosEfectivos(
                            rolAsignado,
                            empleadoActual.rol,
                            empleadoActual.permisosIndividuales,
                            empleadoActual.ubicacion?.tipo,
                        )
                        token.supervision = perfil(empleadoActual.permisosIndividuales)
                    }
                } catch (error) {
                    // Una caída temporal de la base no invalida una sesión que ya
                    // estaba autenticada; se conserva el último acceso conocido.
                    console.error('No se pudieron refrescar los permisos de la sesión:', error)
                }
            }

            // Caja es una herramienta operativa obligatoria para quienes trabajan
            // en el local. Se aplica también a sesiones ya iniciadas.
            token.permisos = aplicarAccesosOperativos(
                token.permisos as ReturnType<typeof permisosDesdeRol>,
                token.ubicacionTipo,
            )
            if ((token.supervision as Supervision | undefined)?.activo) {
                token.permisos = { ...token.permisos as object, permisoAtencion: false, permisoAtencionAdmin: false }
                token.fichadoRemotoHabilitado = false
            }
            return token
        },
        async session({ session, token }) {
            if (session.user) {
                const usuarioSesion = session.user as typeof session.user & UsuarioAutenticado
                usuarioSesion.id = String(token.id)
                usuarioSesion.supervision = token.supervision as Supervision | undefined
                usuarioSesion.rol = token.rol as string | undefined
                usuarioSesion.ubicacionId = token.ubicacionId as string | null | undefined
                usuarioSesion.ubicacionTipo = token.ubicacionTipo as string | null | undefined
                usuarioSesion.permisos = token.permisos as ReturnType<typeof permisosDesdeRol>
                usuarioSesion.fichadoRemotoHabilitado = token.fichadoRemotoHabilitado === true
                usuarioSesion.cajasPermitidas = Array.isArray(token.cajasPermitidas)
                    ? token.cajasPermitidas.map(String)
                    : null
            }
            return session
        },
    },
    pages: {
        signIn: '/login',
    },
    session: {
        strategy: 'jwt',
        maxAge: 8 * 60 * 60, // 8 horas (un turno de trabajo)
    },
}
