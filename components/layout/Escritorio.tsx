'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { usePathname, useRouter } from 'next/navigation'
import type { AccessToken } from '@/lib/access-control'
import { ajustar, anclar, grupos, moduloPara, disponibles, distribuir, tituloVentana, type Rect } from '@/lib/escritorio'
import s from './Escritorio.module.css'
import Espacios, { fondos } from './Espacios'
import { capturar, posicion, type Espacio } from '@/lib/espacios'
import { accesosCategoria, preferenciasValidas, registrarReciente, type Preferencias } from '@/lib/escritorio'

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

function suscribir(fn: () => void) {
    const media = window.matchMedia('(min-width: 769px)')
    media.addEventListener('change', fn)
    return () => media.removeEventListener('change', fn)
}

function leer(clave: string) {
    try { return window.localStorage.getItem(clave) } catch { return null }
}
function guardar(clave: string, valor: string) {
    try { window.localStorage.setItem(clave, valor) } catch { /* almacenamiento bloqueado */ }
}

export function useModoEscritorio(id?: string) {
    const clave = 'erp.modo.' + id
    const [temporal, elegir] = useState<{ clave: string; activo: boolean }>()
    const modo = useSyncExternalStore(suscribir, () => !!id && window.matchMedia('(min-width: 769px)').matches
        && !window.frameElement && (temporal?.clave === clave ? temporal.activo : leer(clave) !== 'panel'), () => false)
    return [modo, () => {
        guardar(clave, modo ? 'panel' : 'ventanas')
        elegir({ clave, activo: !modo })
    }] as const
}

type Props = { usuario: AccessToken & { id?: string }; modo: boolean; children: (acciones: Acciones) => ReactNode }

type Acciones = { abrir: (ruta: string) => void; mostrarInicio: () => void; visible: boolean; cantidad: number }

export default function Escritorio({ usuario, modo, children }: Props) {
    const opciones = disponibles(usuario)
    const pathname = usePathname()
    const router = useRouter()
    const [pagina, mostrar] = useState<string | null>('/')
    const clave = 'erp.distribucion.' + usuario.id
    const claveFondo = 'erp.fondo.' + usuario.id
    const [fondo, cambiarFondo] = useState(() => fondos.find(f => leer(claveFondo) === f) ?? fondos[0])
    const [personalizando, setPersonalizando] = useState(false)
    const [preferencia, elegir] = useState(() => leer(clave) === 'mosaico' ? 'mosaico' : 'cascada')
    const [lista, actualizar] = useState<Ventana[]>([])
    const claveAccesos = 'erp.accesos.' + usuario.id
    const [guardados, cambiarAccesos] = useState<Preferencias>(() => {
        try { return preferenciasValidas(JSON.parse(leer(claveAccesos) ?? 'null'), opciones) }
        catch { return { favoritos: [], recientes: [] } }
    })
    const preferencias = preferenciasValidas(guardados, opciones)
    const { favoritos, recientes } = preferencias
    useEffect(() => {
        if (usuario.id) guardar(claveAccesos, JSON.stringify(guardados))
    }, [claveAccesos, guardados, usuario.id])
    const [categoria, seleccionar] = useState<typeof opciones[number]['grupo'] | 'favoritos' | 'recientes' | null>(
        favoritos.length ? 'favoritos' : null)
    const categorias = [...new Set(opciones.map(m => m.grupo))]
    const actual = typeof categoria === 'number' && categorias.includes(categoria) ? categoria
        : categoria === 'recientes' ? 'recientes' : categoria === 'favoritos' && favoritos.length ? 'favoritos' : categorias[0]
    const accesos = accesosCategoria(actual, opciones, preferencias)

    function estrella(ruta: string) {
        const base = moduloPara(ruta, opciones)?.ruta
        if (!base) return null
        const marcado = favoritos.includes(base)
        return <button type="button" className={s.star} aria-pressed={marcado}
            title={marcado ? 'Quitar de favoritos' : 'Agregar a favoritos'}
            aria-label={(marcado ? 'Quitar de favoritos: ' : 'Agregar a favoritos: ') + moduloPara(base, opciones)?.nombre}
            onClick={() => cambiarAccesos(prev => preferenciasValidas({ ...prev,
                favoritos: prev.favoritos.includes(base) ? prev.favoritos.filter(r => r !== base) : [base, ...prev.favoritos],
            }, opciones))}>{marcado ? '★' : '☆'}</button>
    }
    const [area, medir] = useState({ width: 0, height: 0 })
    const espacio = useRef<HTMLDivElement>(null)
    const orden = useRef(0)
    const serie = useRef(0)
    const gesto = useRef<{ x: number; y: number; rect: Rect; resize: boolean } | null>(null)
    const visible = opciones.length > 0 && modo && pagina === pathname
    const abiertas = lista.filter(v => !v.mini)
    const frente = Math.max(0, ...abiertas.map(v => v.z))
    const pendientes = lista.some(v => v.editada)

    useEffect(() => {
        document.documentElement.toggleAttribute('data-erp-pausa', visible)
        return () => document.documentElement.removeAttribute('data-erp-pausa')
    }, [visible])

    useEffect(() => {
        if (!modo) return
        // Los enlaces normales del panel deben funcionar incluso si ya estamos en su URL.
        function navegar(e: MouseEvent) {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !(e.target instanceof Element)) return
            const link = e.target.closest<HTMLAnchorElement>('aside a[href], header a[href]')
            if (link && link.origin === location.origin && link.target !== '_blank') mostrar(null)
        }
        document.addEventListener('click', navegar, true)
        return () => document.removeEventListener('click', navegar, true)
    }, [modo])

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

    function abrir(ruta: string) {
        const modulo = moduloPara(ruta, opciones)
        if (!modulo) return
        cambiarAccesos(prev => registrarReciente(prev, ruta, opciones))
        mostrar(pathname)
        const id = ++serie.current
        const z = ++orden.current
        const bounds = espacio.current?.getBoundingClientRect()
        const superficie = bounds?.width ? bounds : { width: window.innerWidth, height: window.innerHeight - 190 }
        const mosaico = leer(clave) === 'mosaico'
        actualizar(prev => {
            const total = prev.filter(v => !v.mini).length + 1
            const nueva: Ventana = { id, z, ruta, titulo: tituloVentana(ruta, modulo.nombre) + ' · ' + id,
                rect: distribuir(superficie, total - 1, total, false) }
            const ventanas = [...prev, nueva]
            let indice = 0
            return mosaico ? ventanas.map(v => v.mini ? v : { ...v, max: false, mosaico: { indice: indice++, total } }) : ventanas
        })
    }

    function organizar(mosaico: boolean) {
        const valor = mosaico ? 'mosaico' : 'cascada'
        elegir(valor)
        guardar(clave, valor)
        const rects = abiertas.map((_, i) => distribuir(area, i, abiertas.length, mosaico))
        actualizar(prev => prev.map(v => {
            const i = abiertas.findIndex(a => a.id === v.id)
            return i < 0 ? v : { ...v, max: false, rect: rects[i],
                mosaico: mosaico ? { indice: i, total: abiertas.length } : undefined }
        }))
    }

    function abrirEspacio(espacio: Espacio) {
        if (!area.width || !area.height) return
        const nuevas = espacio.ventanas.flatMap(plano => {
            const modulo = opciones.find(m => m.ruta === plano.ruta)
            if (!modulo) return []
            const id = ++serie.current
            return [{ ...plano, id, z: ++orden.current, titulo: modulo.nombre + ' · ' + id,
                rect: posicion(plano.rect, area) }]
        })
        if (nuevas.length) actualizar(prev => [...prev.map(v => ({ ...v, mini: true })), ...nuevas])
    }

    function conectar(frame: HTMLIFrameElement, v: Ventana) {
        const doc = frame.contentDocument
        if (doc) doc.documentElement.dataset.ventanaErp = ''
        if (!doc || !moduloPara(doc.location.pathname, opciones)) return
        doc.addEventListener('pointerdown', () => activar(v.id), true)
        doc.addEventListener('input', () => cambiar(v.id, { editada: true }), true)
        doc.addEventListener('transferencia-guardada', () => cambiar(v.id, { editada: false }))
        doc.addEventListener('transferencia-retomada', () => cambiar(v.id, { editada: true }))
        doc.addEventListener('click', e => {
            const link = (e.target as Element).closest<HTMLAnchorElement>('a[href]')
            if (!link || link.origin !== location.origin || link.pathname.startsWith('/api/') ||
                link.hasAttribute('download') || link.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || link.hash) return
            e.preventDefault()
            e.stopPropagation()
            const ruta = link.pathname + link.search
            if (moduloPara(ruta, opciones)) abrir(ruta)
            else {
                mostrar(null)
                router.push(ruta)
            }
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

    function soltar(e: PointerEvent, id: number) {
        const g = gesto.current
        gesto.current = null
        const bounds = espacio.current?.getBoundingClientRect()
        if (!bounds || !g || g.resize || Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return
        const ajuste = anclar(bounds, e.clientX - bounds.left, e.clientY - bounds.top)
        if (ajuste) cambiar(id, ajuste)
    }

    const agrupadas = new Map<string, Ventana[]>()
    for (const v of lista) {
        const nombre = moduloPara(v.ruta, opciones)?.nombre
        if (nombre) agrupadas.set(nombre, [...(agrupadas.get(nombre) ?? []), v])
    }
    return <>
        {children({ abrir, mostrarInicio: () => {
            if (visible) actualizar(prev => prev.map(v => ({ ...v, mini: true })))
            mostrar(pathname)
        }, visible, cantidad: lista.length })}
        {visible || lista.length ? createPortal(
            <section aria-label="Escritorio" data-fondo={fondo} className={s.desktop} hidden={!visible}>
                <div className={s.bar}>
                    <strong>Escritorio</strong>
                    <button disabled={!abiertas.length} onClick={() => actualizar(prev => prev.map(v => ({ ...v, mini: true })))}>Minimizar todas</button>
                    <span className={s.fill} />
                    <button aria-pressed={preferencia === 'mosaico'} onClick={() => organizar(true)}>Mosaico</button>
                    <button aria-pressed={preferencia === 'cascada'} onClick={() => organizar(false)}>Cascada</button>
                    <button onClick={() => mostrar(null)}>Volver al panel</button>
                </div>
                <div className={s.personalizacionBar}>
                    <button aria-expanded={personalizando} onClick={() => setPersonalizando(value => !value)}>
                        Personalizar
                    </button>
                    {personalizando && usuario.id && <Espacios usuario={usuario.id} opciones={opciones}
                        capturar={() => capturar(lista, area, opciones)} abrir={abrirEspacio}
                        fondo={fondo} cambiar={valor => { cambiarFondo(valor); guardar(claveFondo, valor) }} />}
                </div>
                <div ref={espacio} className={s.space}>
                    {!abiertas.length && <div className={s.empty}>
                        <strong>{lista.length ? 'Ventanas minimizadas' : 'Escritorio'}</strong>
                        {lista.length ? 'Seleccioná una ventana en la barra inferior.' : 'Elegí un módulo para abrir una ventana.'}
                        <div className={s.categories}>
                            {favoritos.length > 0 && <button aria-pressed={actual === 'favoritos'} onClick={() => seleccionar('favoritos')}>★ Favoritos</button>}
                            {recientes.length > 0 && <button aria-pressed={actual === 'recientes'} onClick={() => seleccionar('recientes')}>Recientes</button>}
                            {categorias.map(i => <button key={i} aria-pressed={actual === i}
                                onClick={() => seleccionar(i)}>{grupos[i]}</button>)}
                        </div>
                        <div className={s.shortcuts}>
                            {accesos.map(m => <div key={m.ruta} className={s.tile}>
                                <button onClick={() => abrir(m.ruta)}><span>{m.icono}</span>{m.nombre}</button>
                                {estrella(m.ruta)}
                            </div>)}
                        </div>
                        {actual === 'recientes' && <button onClick={() => {
                            cambiarAccesos(prev => ({ ...prev, recientes: [] }))
                            seleccionar(null)
                        }}>Limpiar recientes</button>}
                    </div>}
                    {lista.filter(v => moduloPara(v.ruta, opciones)).map(v => {
                        const rect = v.mosaico
                            ? distribuir(area, v.mosaico.indice, v.mosaico.total, true)
                            : ajustar(v.rect, area)
                        const titulo = v.titulo + (v.editada ? ' *' : '')
                        return <section key={v.id} hidden={v.mini} aria-label={titulo} className={s.window}
                            data-active={v.z === frente} style={{ ...(v.max ? { inset: 0 } : rect), zIndex: v.z }}
                            onPointerDownCapture={() => activar(v.id)}>
                            <div className={s.title} onPointerDown={e => !v.max && iniciar(e, rect)}
                                onPointerMove={e => mover(e, v.id)}
                                onPointerUp={e => soltar(e, v.id)}
                                onPointerCancel={() => { gesto.current = null }}
                                onDoubleClick={e => !(e.target as Element).closest('button') && cambiar(v.id, { max: !v.max })}>
                                <span className={s.fill}>{titulo}</span>
                                {estrella(v.ruta)}
                                <button title="Duplicar ventana sin copiar la carga" onClick={() => abrir(v.ruta)}>⧉</button>
                                <button title="Minimizar" onClick={() => cambiar(v.id, { mini: true })}>−</button>
                                <button title={v.max ? 'Restaurar' : 'Maximizar'} onClick={() => cambiar(v.id, { max: !v.max })}>{v.max ? '❐' : '□'}</button>
                                <button title="Cerrar" onClick={() => {
                                    if (!v.editada || confirm('¿Cerrar ' + v.titulo + '? Se perderán los cambios sin guardar.'))
                                        actualizar(prev => prev.filter(item => item.id !== v.id))
                                }}>×</button>
                            </div>
                            <iframe data-escritorio="" data-erp-pausa={!visible || v.mini ? '' : undefined}
                                title={v.titulo} src={v.ruta} onLoad={e => conectar(e.currentTarget, v)} />
                            {!v.max && <div className={s.grip} onPointerDown={e => iniciar(e, rect, true)} onPointerMove={e => mover(e, v.id)} />}
                        </section>
                    })}
                </div>
                <div className={s.tasks}>
                    {Array.from(agrupadas, ([nombre, items]) => items.length === 1 ? items.map(v => <button key={v.id} aria-pressed={!v.mini && v.z === frente}
                        onClick={() => v.z === frente && !v.mini ? cambiar(v.id, { mini: true }) : activar(v.id)}>
                        {v.titulo}{v.editada && ' *'}
                    </button>) : <select key={nombre} aria-label={nombre + ' abiertas'} value=""
                        onChange={e => activar(Number(e.target.value))}>
                        <option value="" disabled>{nombre} × {items.length}{items.some(v => v.editada) && ' *'}</option>
                        {items.map(v => <option key={v.id} value={v.id}>{v.titulo}{v.editada && ' *'}{v.mini ? ' (minimizada)' : v.z === frente ? ' (activa)' : ''}</option>)}
                    </select>)}
                </div>
            </section>, document.body) : null}
    </>
}
