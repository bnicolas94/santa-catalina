'use client'

import { useEffect } from 'react'
import type { Middleware } from 'swr'

function contenedor() {
    return window.frameElement ?? document.documentElement
}

export function pausada() {
    return typeof window !== 'undefined' && contenedor().hasAttribute('data-erp-pausa')
}

// La visibilidad de la pestaña no cambia al minimizar un marco dentro del ERP.
export function alRestaurar(actualizar: () => void) {
    const nodo = contenedor()
    let anterior = pausada()
    const observer = new MutationObserver(() => {
        const actual = pausada()
        if (anterior && !actual) actualizar()
        anterior = actual
    })
    observer.observe(nodo, { attributes: true, attributeFilter: ['data-erp-pausa'] })
    return () => observer.disconnect()
}

// SWR sigue aceptando cargas iniciales y mutate() explícitos durante la pausa.
export const refrescoEscritorio: Middleware = useSWRNext => function useConsulta(key, fetcher, config) {
    const periodica = Boolean(config.refreshInterval)
    const respuesta = useSWRNext(key, fetcher, periodica ? {
        ...config,
        isVisible: () => !pausada() && (config.isVisible?.() ?? true),
    } : config)
    const mutate = respuesta.mutate
    const activa = periodica && Boolean(key)
    useEffect(() => {
        if (!activa) return
        return alRestaurar(() => { void mutate() })
    }, [activa, mutate])
    return respuesta
}
