'use client'

import { useEffect, useState } from 'react'
import { claveBorradores, leerBorrador, type BorradorTransferencia } from '@/lib/borrador-transferencia'

type Props = {
    usuario: string
    sedes: { id: string; nombre: string }[]
    recuperar: (b: BorradorTransferencia) => void
}

export default function BorradoresTransferencia({ usuario, sedes, recuperar }: Props) {
    const prefijo = claveBorradores(usuario)
    const [lista, listar] = useState<{ clave: string; nombre: string }[]>([])
    const [error, avisar] = useState('')
    useEffect(() => {
        function cargar() {
            try {
                const sede = (id: string) => sedes.find(s => s.id === id)?.nombre ?? 'Sin sede'
                listar(Object.keys(localStorage).filter(k => k.startsWith(prefijo)).sort().reverse().flatMap(clave => {
                    const b = leerBorrador(localStorage.getItem(clave))
                    const fecha = Number(clave.slice(prefijo.length).split('-')[0])
                    return b ? [{ clave, nombre: sede(b.origenId) + ' → ' + sede(b.destinoId) + ' · ' +
                        new Date(fecha).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' }) }] : []
                }))
            } catch { avisar('No se pudo acceder a los borradores del equipo.') }
        }
        cargar()
        window.addEventListener('storage', cargar)
        return () => window.removeEventListener('storage', cargar)
    }, [prefijo, sedes])

    async function tomar(clave: string, descartar: boolean) {
        if (descartar && !confirm('¿Eliminar este borrador del equipo?')) return
        try {
            await navigator.locks.request(clave, () => {
                const b = leerBorrador(localStorage.getItem(clave))
                if (!b) throw new Error()
                localStorage.removeItem(clave)
                listar(prev => prev.filter(item => item.clave !== clave))
                if (!descartar) recuperar(b)
            })
        } catch { avisar('El borrador no está disponible. Comprobá si se abrió en otra ventana.') }
    }
    if (!lista.length && !error) return null
    return <section className="card" style={{ padding: 16, marginBottom: 16 }}>
        <h2>Borradores en este equipo</h2>
        <p>Al retomar, el borrador pasa a esta ventana. Volvé a guardarlo si lo querés dejar pendiente.</p>
        {error && <p role="alert">{error}</p>}
        {lista.map(item => <div key={item.clave} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <span>{item.nombre}</span>
            <button className="btn btn-outline" onClick={() => tomar(item.clave, false)}>Retomar</button>
            <button className="btn btn-ghost" onClick={() => tomar(item.clave, true)}>Eliminar</button>
        </div>)}
    </section>
}
