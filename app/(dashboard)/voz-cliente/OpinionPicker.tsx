'use client'

import { useState } from 'react'
import useSWR from 'swr'

type Resultado = { opiniones: { id: string; calificacion: number; createdAt: string; comentario?: string | null; ubicacion: { nombre: string } | null; categorias: { categoria: { nombre: string } }[] }[] }
const leer = async (url: string): Promise<Resultado> => { const r = await fetch(url); if (!r.ok) throw new Error('No se pudieron buscar opiniones.'); return r.json() }

export default function OpinionPicker({ valor, cambiar, deshabilitado = false }: { valor: string; cambiar: (v: string) => void; deshabilitado?: boolean }) {
    const [q, setQ] = useState('')
    const [etiquetas, setEtiquetas] = useState<Record<string, string>>({})
    const { data, error } = useSWR<Resultado>(q.trim().length >= 3 ? `/api/voz-cliente/oportunidades/buscar-opiniones?q=${encodeURIComponent(q.trim())}` : null, leer)
    const elegidas = valor.split(',').map(x => x.trim()).filter(Boolean)
    return <div><label>Buscar opinión por categoría, comentario autorizado o código<input value={q} onChange={e => setQ(e.target.value)} disabled={deshabilitado} placeholder="Escribí al menos tres caracteres" /></label>
        {error && <p role="alert">{error.message}</p>}
        {data?.opiniones.map(o => {
            const resumen = `${o.calificacion} ★ · ${new Date(o.createdAt).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })} · ${o.ubicacion?.nombre ?? 'Sin sucursal'} · ${o.categorias.map(c => c.categoria.nombre).join(', ') || 'Sin categoría'}`
            return <button type="button" key={o.id} disabled={deshabilitado || elegidas.includes(o.id)}
                onClick={() => { setEtiquetas(prev => ({ ...prev, [o.id]: resumen })); cambiar([...elegidas, o.id].join(',')) }} style={{ display: 'block', width: '100%', textAlign: 'left', margin: '0.3rem 0' }}>
                {resumen}{o.comentario ? ` · ${o.comentario.slice(0, 100)}` : ''}
            </button>
        })}
        {elegidas.length > 0 && <div><strong>Seleccionadas:</strong> {elegidas.map(id => <button type="button" key={id} disabled={deshabilitado} onClick={() => cambiar(elegidas.filter(x => x !== id).join(','))}>Quitar {etiquetas[id] ?? id.slice(0, 8)}</button>)}</div>}
    </div>
}
