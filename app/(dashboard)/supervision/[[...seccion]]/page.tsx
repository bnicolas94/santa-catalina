'use client'

import { useSession } from 'next-auth/react'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { AccessToken } from '@/lib/access-control'
import { autorizadas } from '@/lib/supervision'
import { buscar, grupos } from '@/lib/escritorio'

type Datos = { columnas: string[]; filas: string[][]; mas: boolean }

export default function Supervision() {
    const { data, status } = useSession()
    const usuario = data?.user as AccessToken | undefined
    const { seccion } = useParams<{ seccion?: string[] }>()
    if (status === 'loading') return <p>Verificando acceso…</p>
    if (!usuario?.supervision?.activo) return <Link href="/">Volver al inicio</Link>
    const opciones = autorizadas(usuario)
    const vista = opciones.find(v => v.id === seccion?.[0])
    return <section style={{ display: 'grid', gap: 18, gridTemplateColumns: 'minmax(0,1fr)' }}>
        <strong style={{ color: '#11665b' }}>🔒 Supervisión · Solo lectura</strong>
        {vista ? <Tabla key={vista.id} {...usuario.supervision} id={vista.id} nombre={vista.nombre} /> : <>
            <h1>Consultas disponibles</h1>
            <p>{opciones.length ? 'Usá el menú superior para abrir varias ventanas en el escritorio.' : 'No hay consultas habilitadas para tu perfil.'}</p>
            {grupos.map((grupo, i) => opciones.some(v => v.grupo === i) && <div key={grupo}>
                <h3>{grupo}</h3>
                {opciones.filter(v => v.grupo === i).map(v => <Link key={v.id} href={v.ruta}
                    style={{ display: 'inline-block', padding: 12, margin: 6, border: '1px solid #9baeb3', borderRadius: 8 }}>
                    {v.nombre}
                </Link>)}
            </div>)}
        </>}
    </section>
}

function Tabla({ id, nombre, imprimir, exportar }: { id: string; nombre: string; imprimir: boolean; exportar: boolean }) {
    const [pagina, cambiar] = useState(0)
    const [filtro, filtrar] = useState('')
    const [version, actualizar] = useState(0)
    const [resultado, guardar] = useState<{ url: string; datos?: Datos }>()
    const url = '/api/supervision?vista=' + id + '&pagina=' + pagina + '&v=' + version
    useEffect(() => {
        const controller = new AbortController()
        fetch(url, { signal: controller.signal, cache: 'no-store' }).then(async res => {
            if (!res.ok) throw Error()
            const datos = await res.json()
            if (!controller.signal.aborted) guardar({ url, datos })
        }).catch(() => { if (!controller.signal.aborted) guardar({ url }) })
        return () => controller.abort()
    }, [url])
    const datos = resultado?.url === url ? resultado.datos : undefined
    const filas = datos?.filas.filter(f => buscar(f.join(' '), filtro)) ?? []
    return <>
        <style>{'@media print { ' + (imprimir ? 'nav, header, .acciones' : 'body') + ' {display:none!important} }'}</style>
        <h2>{nombre}</h2>
        {id === 'borradores' && <p>Datos del último borrador guardado de cada liquidación. Los cambios pendientes de guardar no aparecen aquí; las marcas pueden diferir de Asistencia.</p>}
        <div className="acciones" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <input type="search" placeholder="Buscar en esta página" value={filtro} onChange={e => filtrar(e.target.value)} />
            <button onClick={() => actualizar(version + 1)}>Actualizar</button>
            <button disabled={!pagina} onClick={() => cambiar(pagina - 1)}>Anterior</button>
            Página {pagina + 1}
            <button disabled={!datos?.mas} onClick={() => cambiar(pagina + 1)}>Siguiente</button>
            {exportar && datos && <a href={url + '&csv=1'}>CSV de página completa</a>}
            {imprimir && datos && <button onClick={() => window.print()}>Imprimir</button>}
        </div>
        {!datos ? <p>{resultado?.url === url ? 'No se pudo consultar. Revisá tu acceso.' : 'Consultando…'}</p> :
            !filas.length ? <p>Sin resultados en esta página.</p> : <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
                    <thead><tr>{datos.columnas.map(c => <th key={c} style={{ background: '#15554e', color: 'white', padding: 12 }}>{c}</th>)}</tr></thead>
                    <tbody>{filas.map((fila, i) => <tr key={i}>{fila.map((v, j) =>
                        <td key={j} style={{ padding: 12, borderBottom: '1px solid #adbaba', whiteSpace: id === 'borradores' && j > 5 ? 'pre-wrap' : 'nowrap', verticalAlign: id === 'borradores' ? 'top' : undefined }}>{v || '—'}</td>
                    )}</tr>)}</tbody>
                </table>
            </div>}
    </>
}
