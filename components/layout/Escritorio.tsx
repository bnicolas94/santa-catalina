'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { usePathname, useRouter } from 'next/navigation'
import type { AccessToken } from '@/lib/access-control'
import { ajustar, disponibles, distribuir, type Rect } from '@/lib/escritorio'
import nav from './Sidebar.module.css'
import s from './Escritorio.module.css'

type Ventana = {
    id: number
    titulo: string
    ruta: string
    rect: Rect
    mosaico?: { indice: number; total: number }
    z: number
    mini?: boolean
    max?: boolean
    editada?: boolean
}

export default function Escritorio({ usuario, collapsed }: { usuario: AccessToken; collapsed: boolean }) {
    const opciones = disponibles(usuario)
    const pathname = usePathname()
    const router = useRouter()
    const [pagina, mostrar] = useState<string | null>(null)
    const [lista, actualizar] = useState<Ventana[]>([])
    const [area, medir] = useState({ width: 0, height: 0 })
    const espacio = useRef<HTMLDivElement>(null)
    const orden = useRef(0)
    const serie = useRef(0)
    const gesto = useRef<{ x: number; y: number; rect: Rect; resize: boolean } | null>(null)
    const visible = pagina === pathname
    const abiertas = lista.filter(v => !v.mini)
    const frente = Math.max(0, ...abiertas.map(v => v.z))
    const pendientes = lista.some(v => v.editada)

    useEffect(() => {
        if (!visible || !espacio.current) return
        const observer = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect
            if (width && height) medir({ width, height })
        })
        observer.observe(espacio.current)
        return () => observer.disconnect()
    }, [visible])

    useEffect(() => {
        if (!pendientes) return
        function advertir(e: BeforeUnloadEvent) {
            e.preventDefault()
            e.returnValue = true
        }
        window.addEventListener('beforeunload', advertir)
        return () => window.removeEventListener('beforeunload', advertir)
    }, [pendientes])

    function cambiar(id: number, patch: Partial<Ventana>) {
        actualizar(prev => prev.map(v => v.id === id ? { ...v, ...patch } : v))
    }

    function activar(id: number) {
        cambiar(id, { mini: false, z: ++orden.current })
    }

    function abrir(ruta: string, nombre: string) {
        const nueva = { id: ++serie.current, z: ++orden.current, ruta,
            titulo: nombre + ' · ' + serie.current, rect: distribuir(area, abiertas.length, 1, false) }
        actualizar(prev => [...prev, nueva])
    }

    function organizar(mosaico: boolean) {
        const rects = abiertas.map((_, i) => distribuir(area, i, abiertas.length, mosaico))
        actualizar(prev => prev.map(v => {
            const i = abiertas.findIndex(a => a.id === v.id)
            return i < 0 ? v : { ...v, max: false, rect: rects[i],
                mosaico: mosaico ? { indice: i, total: abiertas.length } : undefined }
        }))
    }

    function conectar(frame: HTMLIFrameElement, v: Ventana) {
        const doc = frame.contentDocument
        if (!doc || doc.location.pathname !== v.ruta) return
        doc.addEventListener('pointerdown', () => activar(v.id), true)
        doc.addEventListener('input', () => cambiar(v.id, { editada: true }), true)
        doc.addEventListener('transferencia-guardada', () => cambiar(v.id, { editada: false }))
        doc.addEventListener('click', e => {
            const link = (e.target as Element).closest<HTMLAnchorElement>('a[href]')
            if (!link || link.origin !== location.origin || link.hasAttribute('download')) return
            e.preventDefault()
            e.stopPropagation()
            mostrar(null)
            router.push(link.pathname + link.search + link.hash)
        }, true)
    }

    function iniciar(e: PointerEvent, rect: Rect, resize = false) {
        if (e.button !== 0 || (e.target as Element).closest('button')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        gesto.current = { x: e.clientX, y: e.clientY, rect, resize }
    }

    function mover(e: PointerEvent, id: number) {
        const g = gesto.current
        if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        const x = e.clientX - g.x
        const y = e.clientY - g.y
        const r = g.rect
        const rect = g.resize
            ? { ...r, width: Math.min(area.width - r.left, r.width + x), height: Math.min(area.height - r.top, r.height + y) }
            : { ...r, left: r.left + x, top: r.top + y }
        cambiar(id, { rect: ajustar(rect, area), mosaico: undefined })
    }

    if (!opciones.length) return null
    return <>
        <button type="button" title="Escritorio" aria-label="Escritorio" aria-pressed={visible}
            className={[nav.navItem, s.launch, visible ? nav.active : ''].join(' ')}
            onClick={() => mostrar(visible ? null : pathname)}>
            <span className={nav.navIcon}>▣</span>
            {!collapsed && <span>Escritorio {lista.length > 0 && '(' + lista.length + ')'}</span>}
        </button>
        {pagina !== null || lista.length ? createPortal(
            <section aria-label="Escritorio" className={s.desktop} hidden={!visible}>
                <div className={s.bar}>
                    {opciones.map(m => <button key={m.ruta} onClick={() => abrir(m.ruta, m.nombre)}>+ {m.nombre}</button>)}
                    <span className={s.fill} />
                    <button disabled={!abiertas.length} onClick={() => organizar(true)}>Mosaico</button>
                    <button disabled={!abiertas.length} onClick={() => organizar(false)}>Cascada</button>
                    <button onClick={() => mostrar(null)}>Volver al panel</button>
                </div>
                <div ref={espacio} className={s.space}>
                    {!abiertas.length && <div className={s.empty}>
                        <strong>{lista.length ? 'Ventanas minimizadas' : 'Escritorio'}</strong>
                        {lista.length ? 'Seleccioná una ventana en la barra inferior.' : 'Abrí un módulo arriba. Podés abrirlo varias veces.'}
                    </div>}
                    {lista.map(v => {
                        const rect = v.mosaico
                            ? distribuir(area, v.mosaico.indice, v.mosaico.total, true)
                            : ajustar(v.rect, area)
                        const titulo = v.titulo + (v.editada ? ' *' : '')
                        return <section key={v.id} hidden={v.mini} aria-label={titulo} className={s.window}
                            data-active={v.z === frente} style={{ ...(v.max ? { inset: 0 } : rect), zIndex: v.z }}
                            onPointerDownCapture={() => activar(v.id)}>
                            <div className={s.title} onPointerDown={e => !v.max && iniciar(e, rect)}
                                onPointerMove={e => mover(e, v.id)}
                                onDoubleClick={e => !(e.target as Element).closest('button') && cambiar(v.id, { max: !v.max })}>
                                <span className={s.fill}>{titulo}</span>
                                <button title="Minimizar" onClick={() => cambiar(v.id, { mini: true })}>−</button>
                                <button title={v.max ? 'Restaurar' : 'Maximizar'} onClick={() => cambiar(v.id, { max: !v.max })}>{v.max ? '❐' : '□'}</button>
                                <button title="Cerrar" onClick={() => {
                                    if (!v.editada || confirm('¿Cerrar ' + v.titulo + '? Se perderán los cambios sin guardar.'))
                                        actualizar(prev => prev.filter(item => item.id !== v.id))
                                }}>×</button>
                            </div>
                            <iframe data-escritorio="" title={v.titulo} src={v.ruta} onLoad={e => conectar(e.currentTarget, v)} />
                            {!v.max && <div className={s.grip} onPointerDown={e => iniciar(e, rect, true)} onPointerMove={e => mover(e, v.id)} />}
                        </section>
                    })}
                </div>
                <div className={s.tasks}>
                    {lista.map(v => <button key={v.id} aria-pressed={!v.mini && v.z === frente}
                        onClick={() => v.z === frente && !v.mini ? cambiar(v.id, { mini: true }) : activar(v.id)}>
                        {v.titulo}{v.editada && ' *'}
                    </button>)}
                </div>
            </section>, document.body) : null}
    </>
}
