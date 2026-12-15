'use client'

import { useSyncExternalStore } from 'react'
import Header from '@/components/layout/Header'
import styles from './empleados.module.css'

const subscribe = () => () => {}
function contexto() {
    if (window.frameElement?.hasAttribute('data-escritorio')) return 'ventana'
    return window.location.hostname.startsWith('empleados.') ? 'portal' : 'erp'
}

export default function EmpleadosLayout({ children }: { children: React.ReactNode }) {
    const vista = useSyncExternalStore(subscribe, contexto, () => 'erp')
    if (vista === 'ventana') return <main className={styles.content}>{children}</main>
    return (
        <div className={styles.empleadosLayout}>
            <Header portalPersonal={vista === 'portal'} />
            <main className={styles.content}>{children}</main>
        </div>
    )
}
