'use client'

import { useSyncExternalStore } from 'react'
import Sidebar from '@/components/layout/Sidebar'
import Header from '@/components/layout/Header'
import styles from './dashboard.module.css'

const subscribe = () => () => {}
const enVentana = () => window.frameElement?.hasAttribute('data-escritorio') ?? false

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const interna = useSyncExternalStore(subscribe, enVentana, () => false)
    if (interna) return <main style={{ padding: 16 }}>{children}</main>
    return (
        <div className={styles.dashboardLayout}>
            <Sidebar />
            <div className={styles.mainArea}>
                <Header />
                <main className={styles.content}>
                    {children}
                </main>
            </div>
        </div>
    )
}
