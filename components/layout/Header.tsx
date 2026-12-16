'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSession, signOut } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { buscar, disponibles, grupos, subcategoria } from '@/lib/escritorio'
import type { AccessToken } from '@/lib/access-control'
import Escritorio, { useModoEscritorio } from './Escritorio'
import s from './Header.module.css'

type Usuario = AccessToken & { id?: string; fichadoRemotoHabilitado?: boolean }
type Acceso = { ruta: string; nombre: string; grupo: string; icono: string; ventana?: boolean; seccion?: string }

function accesos(usuario: Usuario): Acceso[] {
    const items: Acceso[] = disponibles(usuario).map(m => ({ ...m, grupo: grupos[m.grupo], ventana: true, seccion: subcategoria(m) }))
    if (usuario.supervision?.activo) return items
    const admin = usuario.rol === 'ADMIN'
    const permisos = usuario.permisos
    function agregar(grupo: string, ruta: string, nombre: string, icono: string, permitido = admin) {
        if (permitido) items.push({ grupo, ruta, nombre, icono })
    }
    agregar('Inicio', '/', 'Panel general', '🏠', admin || (permisos ? permisos.permisoDashboard === true : ['COORD_PROD', 'ADMIN_OPS'].includes(usuario.rol ?? '')))
    agregar('Ventas', 'https://atencion.santacatalina.online', 'Atención', '💬',
        admin || (permisos ? permisos.permisoAtencion === true : usuario.rol === 'ATENCION'))
    agregar('Personal', '/mi-fichado', 'Mi fichado', '⏱️', usuario.fichadoRemotoHabilitado === true)
    return items
}

const categorias = ['Inicio', 'Ventas', 'Producción', 'Inventario', 'Compras', 'Finanzas', 'Logística', 'Personal', 'Reportes', 'Calidad', 'Sistema']

export default function Header({ portalPersonal = false }: { portalPersonal?: boolean }) {
    const { data: session } = useSession()
    const usuario = session?.user as Usuario | undefined
    const [preferencia, alternar] = useModoEscritorio(usuario?.id)
    const modo = !portalPersonal && preferencia
    const [abierto, desplegar] = useState('')
    const [compacto, expandir] = useState(false)
    const [texto, filtrar] = useState('')
    const header = useRef<HTMLElement>(null)
    const pathname = usePathname()
    const lista = usuario ? accesos(usuario) : []
    const integrado = !portalPersonal && lista.some(item => item.ventana)
    const categoriasVisibles = categorias.filter(cat => lista.some(item => item.grupo === cat))
    const resultados = lista.filter(item => buscar([item.nombre, item.grupo, item.seccion].join(' '), texto))

    function cerrar() {
        desplegar('')
        filtrar('')
        expandir(false)
    }

    useEffect(() => {
        if (!abierto) return
        const fuera = (e: Event) => { if (!header.current?.contains(e.target as Node)) cerrar() }
        const teclado = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
        window.addEventListener('keydown', teclado)
        document.addEventListener('pointerdown', fuera, true)
        document.addEventListener('focusin', fuera)
        window.addEventListener('blur', cerrar)
        return () => {
            window.removeEventListener('keydown', teclado)
            document.removeEventListener('pointerdown', fuera, true)
            document.removeEventListener('focusin', fuera)
            window.removeEventListener('blur', cerrar)
        }
    }, [abierto])

    return <Escritorio key={usuario?.id} usuario={usuario ?? { permisos: {} }} modo={modo}>
        {({ abrir, mostrarInicio, visible, cantidad }) => {
            function opcion(item: Acceso) {
                const contenido = <><span aria-hidden>{item.icono}</span>{item.nombre}</>
                const fueraDelPortal = portalPersonal && item.ruta.startsWith('/') &&
                    !item.ruta.startsWith('/empleados') && item.ruta !== '/mi-fichado'
                const destino = fueraDelPortal ? 'https://app.santacatalina.online' + item.ruta : item.ruta
                return modo && item.ventana
                    ? <button key={item.ruta} onClick={() => { cerrar(); abrir(item.ruta) }}>{contenido}</button>
                    : <Link key={item.ruta} href={destino} onClick={cerrar}
                        aria-current={!fueraDelPortal && !visible && pathname === item.ruta ? 'page' : undefined}>{contenido}</Link>
            }

            return <header className={s.header} ref={header}>
                <div className={s.row}>
                    <button className={s.mobile} aria-label="Menú" aria-expanded={compacto}
                        onClick={() => { expandir(!compacto); desplegar(compacto ? '' : 'menu') }}>☰</button>
                    <strong className={s.brand}>Santa Catalina <small>{usuario?.supervision?.activo ? '🔒 Solo lectura' : 'ERP'}</small></strong>
                    {integrado && <button className={s.desktop} aria-pressed={visible} onClick={() => {
                        cerrar()
                        if (!modo) alternar()
                        mostrarInicio()
                    }}>▣ Escritorio{cantidad > 0 && ' (' + cantidad + ')'}</button>}
                    <div className={s.search}>
                        <input type="search" placeholder="Buscar módulo…" aria-label="Buscar módulo" value={texto}
                            onFocus={() => { expandir(false); desplegar('buscar') }} onClick={() => { expandir(false); desplegar('buscar') }}
                            onChange={e => { filtrar(e.target.value); expandir(false); desplegar('buscar') }}
                            onKeyDown={e => {
                                if (e.key === 'Enter' && abierto === 'buscar') {
                                    header.current?.querySelector<HTMLElement>('[data-resultados] :is(button,a)')?.click()
                                }
                            }} />
                        {abierto === 'buscar' && <div className={s.panel} data-resultados="">
                            {resultados.length ? resultados.map(opcion) : <p>Sin coincidencias</p>}
                        </div>}
                    </div>
                    <span className={s.user}>{session?.user?.name}</span>
                    {integrado && modo && <button className={s.desktop} onClick={() => { cerrar(); alternar() }}>Modo tradicional</button>}
                    <button onClick={async () => {
                        if (cantidad && !confirm('Al salir se cerrarán las ventanas y se perderán las cargas sin guardar. ¿Salir?')) return
                        await signOut({ redirect: false })
                        window.location.assign('/login')
                    }}>Salir</button>
                </div>
                <nav aria-label="Módulos" className={s.nav} data-open={compacto}>
                    {categoriasVisibles.map(cat => <div className={s.category} key={cat}>
                        <button aria-expanded={abierto === cat} onClick={() => desplegar(abierto === cat ? (compacto ? 'menu' : '') : cat)}>
                            {cat} <small>▾</small>
                        </button>
                        {abierto === cat && <div className={s.panel}>
                            {lista.filter(m => m.grupo === cat && !m.seccion).map(opcion)}
                            {['Legajos', 'Asistencia', 'Liquidaciones y recibos', 'Selección', 'Administración', 'Pedidos', 'Integraciones'].map(seccion => {
                                const items = lista.filter(m => m.grupo === cat && m.seccion === seccion)
                                return items.length ? <details key={seccion}>
                                    <summary>{seccion}</summary>
                                    {items.map(opcion)}
                                </details> : null
                            })}
                        </div>}
                    </div>)}
                </nav>
            </header>
        }}
    </Escritorio>
}
