'use client'

import { SessionProvider } from 'next-auth/react'
import { SWRConfig } from 'swr'
import { refrescoEscritorio } from './refrescoEscritorio'

const consultas = { use: [refrescoEscritorio] }

export default function AuthProvider({
    children,
}: {
    children: React.ReactNode
}) {
    return <SessionProvider><SWRConfig value={consultas}>{children}</SWRConfig></SessionProvider>
}
