'use client'

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { useState, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import styles from './Sidebar.module.css'
import Escritorio, { useModoEscritorio } from './Escritorio'
import { disponibles } from '@/lib/escritorio'

interface MenuItem {
    label: string;
    href: string;
    icon: string;
    roles: string[];
    permissionKey?: string;
    disabled?: boolean;
}

const menuItems: MenuItem[] = [
    { label: 'Mi fichado', href: '/mi-fichado', icon: '⏱️', roles: [], },
    { label: 'Evaluación de candidatos', href: '/evaluaciones-candidatos', icon: '📋', roles: ['ADMIN'], permissionKey: 'permisoPersonalSeleccion' },
    { label: 'Postulaciones', href: process.env.NODE_ENV === 'production' ? 'https://app.santacatalina.online/postulaciones' : '/postulaciones', icon: '📝', roles: ['ADMIN'], permissionKey: 'permisoPersonalSeleccion' },
    { label: 'Diario de errores', href: '/diario-errores', icon: '📓', roles: ['ADMIN'], permissionKey: 'permisoDiarioErrores' },
    { label: 'Voz del cliente', href: '/voz-cliente', icon: '💬', roles: ['ADMIN'], permissionKey: 'permisoVozVer' },
    { label: 'Sedes', href: '/sedes', icon: '📍', roles: ['ADMIN'] },
    { label: 'Cajas por sede', href: '/cajas', icon: '💰', roles: ['ADMIN'] },
    { label: 'Entregas y stock', href: '/cajas/google-sheets/stock', icon: '📦', roles: ['ADMIN'] },
    { label: 'Pedidos online → Excel', href: '/pedidos-online-excel', icon: '🔄', roles: ['ADMIN'] },
    {
        label: 'Dashboard',
        href: '/',
        icon: '🏠',
        roles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'],
        permissionKey: 'permisoDashboard',
    },
    {
        label: 'Producción',
        href: '/produccion',
        icon: '🏗️',
        roles: ['ADMIN', 'COORD_PROD', 'OPERARIO'],
        permissionKey: 'permisoProduccion',
    },
    {
        label: 'Pantalla de stock',
        href: '/produccion/pantalla',
        icon: '📺',
        roles: ['ADMIN', 'COORD_PROD', 'OPERARIO', 'PRODUCCION', 'ADMIN_OPS'],
        permissionKey: 'permisoPantallaProduccion',
    },
    {
        label: 'Posicionamiento',
        href: '/produccion/posicionamiento',
        icon: '📍',
        roles: ['ADMIN', 'COORD_PROD'],
        permissionKey: 'permisoProduccion',
    },
    {
        label: 'Historial Pos.',
        href: '/produccion/historial',
        icon: '📜',
        roles: ['ADMIN', 'COORD_PROD'],
        permissionKey: 'permisoProduccion',
    },

    {
        label: 'Productos',
        href: '/productos',
        icon: '📋',
        roles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'],
        permissionKey: 'permisoStock',
    },
    {
        label: 'Insumos',
        href: '/insumos',
        icon: '📦',
        roles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'],
        permissionKey: 'permisoStock',
    },
    {
        label: 'Conteos',
        href: '/conteos-insumos',
        icon: '🧮',
        roles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'],
        permissionKey: 'permisoStock',
    },
    { label: 'Stock del local', href: '/stock-sucursales', icon: '📦', roles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'] },
    { label: 'Pedidos de reposición', href: '/stock-sucursales/central', icon: '📥', roles: ['ADMIN'], permissionKey: 'permisoCompras' },
    {
        label: 'Compras',
        href: '/compras',
        icon: '🛒',
        roles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'],
        permissionKey: 'permisoCompras',
    },
    {
        label: 'Órdenes de compra',
        href: '/compras/ordenes',
        icon: '📝',
        roles: ['ADMIN', 'COORD_PROD', 'ADMIN_OPS'],
        permissionKey: 'permisoCompras',
    },
    {
        label: 'Proveedores',
        href: '/proveedores',
        icon: '🚛',
        roles: ['ADMIN', 'ADMIN_OPS'],
        permissionKey: 'permisoCompras',
    },
    {
        label: 'Clientes',
        href: '/clientes',
        icon: '👥',
        roles: ['ADMIN', 'ADMIN_OPS'],
        permissionKey: 'permisoClientes',
    },
    {
        label: 'Pedidos',
        href: '/pedidos',
        icon: '🧾',
        roles: ['ADMIN', 'ADMIN_OPS'],
        permissionKey: 'permisoPedidos',
    },
    {
        label: 'Atención',
        href: 'https://atencion.santacatalina.online',
        icon: '💬',
        roles: ['ADMIN', 'ATENCION'],
        permissionKey: 'permisoAtencion',
    },
    {
        label: 'Importar',
        href: '/importar',
        icon: '📥',
        roles: ['ADMIN', 'ADMIN_OPS'],
        permissionKey: 'permisoPedidos',
    },
    {
        label: 'Logística',
        href: '/logistica',
        icon: '🚚',
        roles: ['ADMIN', 'LOGISTICA'],
        permissionKey: 'permisoLogistica',
    },
    {
        label: 'Flota',
        href: '/logistica/flota',
        icon: '🚐',
        roles: ['ADMIN', 'LOGISTICA'],
        permissionKey: 'permisoFlota',
    },
    {
        label: 'Costos',
        href: '/costos',
        icon: '📉',
        roles: ['ADMIN'],
        permissionKey: 'permisoCostos',
    },
    {
        label: 'Caja',
        href: '/caja',
        icon: '💰',
        roles: ['ADMIN'],
        permissionKey: 'permisoCaja',
    },

    {
        label: 'Reportes',
        href: '/reportes',
        icon: '📈',
        roles: ['ADMIN'],
        permissionKey: 'permisoReportes',
    },
    {
        label: 'Empleados',
        href: 'https://empleados.santacatalina.online',
        icon: '👥',
        roles: ['ADMIN'],
        permissionKey: 'permisoPersonal',
    },
]

export default function Sidebar() {
    const pathname = usePathname()
    const { data: session } = useSession()
    const [collapsed, setCollapsed] = useState(false)
    const [mobileOpen, setMobileOpen] = useState(false)

    useEffect(() => {
        const handleToggle = () => {
            console.log('Sidebar received toggleSidebar event');
            setMobileOpen(prev => !prev);
        }
        window.addEventListener('toggleSidebar', handleToggle)
        return () => window.removeEventListener('toggleSidebar', handleToggle)
    }, [])

    // Cerrar el menú en mobile al cambiar de ruta
    useEffect(() => {
        const frame = requestAnimationFrame(() => setMobileOpen(false))
        return () => cancelAnimationFrame(frame)
    }, [pathname])

    const usuario = session?.user as { id?: string; rol?: string; ubicacionTipo?: string; permisos?: Record<string, boolean> | null; fichadoRemotoHabilitado?: boolean } | undefined
    const userRol = usuario?.rol
    const ubicacionTipo = usuario?.ubicacionTipo?.toUpperCase()
    const permisos = usuario?.permisos
    const [modo, alternar] = useModoEscritorio(usuario?.id)
    const integrados = usuario ? disponibles(usuario) : []

    const filteredItems = menuItems.filter(item => {
        if (modo && integrados.some(m => m.ruta === item.href)) return false
        if (item.href === '/mi-fichado') return (session?.user as { fichadoRemotoHabilitado?: boolean } | undefined)?.fichadoRemotoHabilitado === true
        if (item.href === '/stock-sucursales') return ubicacionTipo === 'LOCAL'
        // ADMIN siempre ve todo
        if (userRol === 'ADMIN') return true

        if (item.href === '/stock-sucursales/central') return permisos?.permisoCompras === true || permisos?.permisoStock === true
        if (item.href === '/voz-cliente') return ['permisoVozVer', 'permisoVozCasos', 'permisoVozOportunidades', 'permisoVozEstadisticas', 'permisoVozInvitaciones', 'permisoVozConfiguracion'].some(p => permisos?.[p] === true)

        if (ubicacionTipo === 'LOCAL') {
            // Las operaciones de Producción pertenecen a Fábrica; la pantalla de stock es de consulta.
            if (item.href !== '/produccion/pantalla' && (item.href === '/produccion' || item.href.startsWith('/produccion/'))) return false

            // En el local Caja siempre debe estar disponible para registrar depósitos.
            if (item.href === '/caja') return true
        }

        // Si tiene un permiso específico para esta sección, y está activo, lo dejamos pasar
        if (item.permissionKey && permisos) {
            return permisos[item.permissionKey] === true
        }

        // Fallback a los roles hardcodeados antiguos si no hay permiso dinámico seteado
        return item.roles.includes(userRol ?? '')
    })

    return (
        <>
            {mobileOpen && (
                <div 
                    className={styles.overlay} 
                    onClick={() => setMobileOpen(false)}
                />
            )}
            <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} ${mobileOpen ? styles.mobileOpen : ''}`}>
            {/* Logo */}
            <div className={styles.logoContainer}>
                <Link href="/" className={styles.logoLink}>
                    <Image
                        src="/images/logo.png"
                        alt="Santa Catalina"
                        width={collapsed ? 40 : 60}
                        height={collapsed ? 40 : 60}
                        className={styles.logoImage}
                    />
                    {!collapsed && (
                        <div className={styles.logoText}>
                            <span className={styles.logoTitle}>SANTA CATALINA</span>
                            <span className={styles.logoSubtitle}>Sistema de Gestión</span>
                        </div>
                    )}
                </Link>
            </div>

            {/* Navigation */}
            <nav className={styles.nav}>
                {usuario && <Escritorio key={usuario.id} usuario={usuario} collapsed={collapsed} modo={modo} alternar={alternar} />}
                {filteredItems.map((item) => {
                    // El item es activo si es el "match" más largo (específico) que coincide con la ruta actual
                    const isLongestMatch = item.href !== '/' && 
                        (pathname === item.href || pathname?.startsWith(item.href + '/')) &&
                        !filteredItems.some(other => 
                            other.href !== item.href && 
                            other.href.length > item.href.length && 
                            (pathname === other.href || pathname?.startsWith(other.href + '/'))
                        );

                    const isActive = item.href === '/' ? pathname === '/' : isLongestMatch;

                    return (
                        <Link
                            key={item.href}
                            href={item.disabled ? '#' : item.href}
                            className={`${styles.navItem} ${isActive ? styles.active : ''} ${item.disabled ? styles.disabled : ''
                                }`}
                            title={collapsed ? item.label : undefined}
                            onClick={(e) => item.disabled && e.preventDefault()}
                        >
                            <span className={styles.navIcon}>{item.icon}</span>
                            {!collapsed && (
                                <>
                                    <span className={styles.navLabel}>{item.label}</span>
                                    {item.disabled && (
                                        <span className={styles.comingSoon}>Próx.</span>
                                    )}
                                </>
                            )}
                        </Link>
                    )
                })}
            </nav>

            {/* Collapse toggle */}
            <button
                className={styles.collapseBtn}
                onClick={() => setCollapsed(!collapsed)}
                title={collapsed ? 'Expandir menú' : 'Colapsar menú'}
            >
                {collapsed ? '→' : '←'}
            </button>
        </aside>
        </>
    )
}
