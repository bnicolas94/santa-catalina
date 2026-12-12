'use client'

import Image from 'next/image'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AccesoPublico, ContextoPublico, ModalidadOpinion } from '@/lib/voz-cliente/publico-validacion'
import { esConfirmacionPositiva } from '@/lib/voz-cliente/resultado'
import styles from './opinion.module.css'

type ErrorVista = { titulo: string; mensaje: string; codigo: string }
type Respuestas = {
    calificacion: number
    ubicacionId: string | null | undefined
    modalidad: ModalidadOpinion | null
    aspectos: Record<string, number | 'NO_APLICA'>
    categorias: string[]
    detalle: string
    comentario: string
    recompra: '' | 'SI' | 'TAL_VEZ' | 'NO'
    deseaContacto: boolean | null
    usarPedido: boolean
    nombre: string
    telefono: string
}

const inicial: Respuestas = { calificacion: 0, ubicacionId: undefined, modalidad: null, aspectos: {}, categorias: [], detalle: '', comentario: '', recompra: '', deseaContacto: null, usarPedido: false, nombre: '', telefono: '' }
const descripciones = ['', 'Muy mala', 'Mala', 'Regular', 'Buena', 'Excelente']
const grupos: Array<{ titulo: string; codigos: string[] }> = [
    { titulo: 'Producto', codigos: ['calidad_producto', 'sabor_producto', 'frescura_producto', 'presentacion_producto'] },
    { titulo: 'Preparación del pedido', codigos: ['producto_incorrecto', 'productos_faltantes', 'personalizacion_incorrecta'] },
    { titulo: 'Atención y entrega', codigos: ['atencion_cliente', 'demora_entrega', 'demora_retiro'] },
    { titulo: 'Experiencia de compra', codigos: ['facilidad_compra', 'disponibilidad', 'precios'] },
    { titulo: 'Otros', codigos: ['inocuidad', 'otros', 'ninguno'] },
]
const nombres: Record<string, string> = { inocuidad: 'Posible problema de seguridad alimentaria', otros: 'Otro inconveniente', ninguno: 'Nada, todo estuvo bien' }
const aspectoPorCategoria: Record<string, string> = {
    calidad_producto: 'calidad_producto', sabor_producto: 'sabor_producto', frescura_producto: 'frescura_producto', presentacion_producto: 'presentacion_producto',
    producto_incorrecto: 'producto_incorrecto', productos_faltantes: 'productos_faltantes', personalizacion_incorrecta: 'personalizacion_incorrecta',
    atencion_cliente: 'atencion_cliente', demora_entrega: 'puntualidad', demora_retiro: 'puntualidad', facilidad_compra: 'facilidad_compra',
    disponibilidad: 'disponibilidad', precios: 'precios', inocuidad: 'inocuidad',
}

function errorPara(status: number, mensaje: string): ErrorVista {
    if (status === 404) return { codigo: 'invalido', titulo: 'Este enlace no es válido', mensaje: 'Revisá el enlace que recibiste o pedí uno nuevo.' }
    if (status === 410 && /revocad/i.test(mensaje)) return { codigo: 'revocado', titulo: 'Esta invitación fue revocada', mensaje: 'Ya no se pueden enviar respuestas desde este enlace.' }
    if (status === 410) return { codigo: 'vencido', titulo: 'Este enlace venció', mensaje: 'Pedí una nueva invitación para compartir tu experiencia.' }
    if (status === 409 && /carg|formulario|venci[oó]/i.test(mensaje)) return { codigo: 'desactualizado', titulo: 'Necesitamos actualizar el formulario', mensaje: 'El formulario estuvo abierto demasiado tiempo. Volvé a cargarlo para responder.' }
    if (status === 409) return { codigo: 'enviado', titulo: 'Tu opinión ya fue enviada', mensaje: 'Gracias por tomarte el tiempo de responder. Este enlace no permite editar la respuesta.' }
    if (status === 503) return { codigo: 'deshabilitado', titulo: 'El formulario no está disponible', mensaje: 'Estamos realizando una pausa. Intentá nuevamente más tarde.' }
    return { codigo: 'servidor', titulo: 'No pudimos cargar el formulario', mensaje: 'Ocurrió un error temporal. Podés volver a intentarlo.' }
}

function nombreCategoria(codigo: string, modalidad: ModalidadOpinion | null, canal: string | null) {
    if (codigo !== 'atencion_cliente') return nombres[codigo]
    const origen = (canal ?? '').toLowerCase()
    if (origen.includes('telefono') || origen.includes('teléfono') || origen.includes('phone')) return 'Atención telefónica'
    if (modalidad === 'DELIVERY') return 'Atención del chofer'
    if (modalidad === 'RETIRO') return 'Atención en el local'
    return 'Atención al cliente'
}

function Estrellas({ valor, cambiar, etiqueta, compactas = false }: { valor: number; cambiar: (valor: number) => void; etiqueta: string; compactas?: boolean }) {
    return <div className={`${styles.estrellas} ${compactas ? styles.estrellasCompactas : ''}`} role="group" aria-label={etiqueta}>
        {[1, 2, 3, 4, 5].map(estrella => <button key={estrella} type="button" className={styles.estrella}
            aria-label={`${estrella} ${estrella === 1 ? 'estrella' : 'estrellas'}`}
            aria-pressed={valor === estrella} onClick={() => cambiar(estrella)}>
            <span aria-hidden="true" className={estrella <= valor ? styles.estrellaActiva : ''}>★</span>
        </button>)}
    </div>
}

export default function FormularioOpinion({ acceso, vistaPrevia, pasoInicial = 1, estadoInicial }: {
    acceso: AccesoPublico | null; vistaPrevia?: ContextoPublico; pasoInicial?: number; estadoInicial?: string
}) {
    const [contexto, setContexto] = useState<ContextoPublico | null>(vistaPrevia ?? null)
    const [cargando, setCargando] = useState(!vistaPrevia)
    const [errorVista, setErrorVista] = useState<ErrorVista | null>(estadoInicial === 'conexion'
        ? { codigo: 'conexion', titulo: 'Sin conexión', mensaje: 'No pudimos conectarnos. Revisá tu conexión e intentá nuevamente.' }
        : estadoInicial && !estadoInicial.startsWith('confirmado') ? errorPara(({ invalido: 404, vencido: 410, revocado: 410, enviado: 409, deshabilitado: 503, servidor: 500 } as Record<string, number>)[estadoInicial] ?? 500, estadoInicial === 'revocado' ? 'revocada' : '') : null)
    const [paso, setPaso] = useState(pasoInicial)
    const [mostrarOpcionesMejora, setMostrarOpcionesMejora] = useState(false)
    const [respuestas, setRespuestas] = useState<Respuestas>(inicial)
    const [enviando, setEnviando] = useState(false)
    const [errorEnvio, setErrorEnvio] = useState('')
    const [confirmacion, setConfirmacion] = useState<{ positiva: boolean; deseaContacto: boolean } | null>(estadoInicial === 'confirmado' ? { positiva: true, deseaContacto: false } : estadoInicial === 'confirmado-desfavorable' ? { positiva: false, deseaContacto: true } : null)
    const claveEnvio = useRef<string | null>(null)
    const tituloRef = useRef<HTMLHeadingElement>(null)

    const cargar = useCallback(async (signal?: AbortSignal) => {
        if (vistaPrevia) return
        if (!acceso) { setErrorVista(errorPara(404, '')); setCargando(false); return }
        setCargando(true)
        setErrorVista(null)
        try {
            const response = await fetch('/api/voz-cliente/publico/contexto', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(acceso), signal, cache: 'no-store', referrerPolicy: 'no-referrer' })
            const body = await response.json()
            if (!response.ok) { setErrorVista(errorPara(response.status, body.error ?? '')); return }
            setContexto(body as ContextoPublico)
        } catch {
            if (!signal?.aborted) setErrorVista({ codigo: 'conexion', titulo: 'Sin conexión', mensaje: 'No pudimos conectarnos. Revisá tu conexión e intentá nuevamente.' })
        } finally { if (!signal?.aborted) setCargando(false) }
    }, [acceso, vistaPrevia])

    useEffect(() => { const controller = new AbortController(); void cargar(controller.signal); return () => controller.abort() }, [cargar])
    useEffect(() => { tituloRef.current?.focus() }, [paso, errorVista, confirmacion])

    const modalidad = contexto?.modalidad ?? respuestas.modalidad
    const pregunta = (codigo: string) => contexto?.preguntas.find(p => p.codigo === codigo)
    const maxDetalle = (pregunta('motivo_disconformidad')?.condiciones as { maxCalificacion?: number } | null)?.maxCalificacion
    const mostrarDetalle = respuestas.categorias.length > 0 && !respuestas.categorias.includes('ninguno') &&
        (maxDetalle === undefined || respuestas.calificacion <= maxDetalle)
    const sucursalDefinida = Boolean(contexto?.sucursal || contexto?.sucursalTexto)
    const categoriasVisibles = useMemo(() => contexto?.categorias.filter(c =>
        !contexto.categorias.some(h => h.padreCodigo === c.codigo) || c.codigo === 'otros').filter(c =>
            (c.codigo !== 'demora_entrega' || modalidad !== 'RETIRO') && (c.codigo !== 'demora_retiro' || modalidad !== 'DELIVERY')) ?? [], [contexto, modalidad])
    const aspectos = useMemo(() => contexto?.preguntas.filter(p => p.tipo === 'ASPECTO') ?? [], [contexto])
    const aspectoConProblema = Object.values(respuestas.aspectos).some(valor => typeof valor === 'number' && valor <= 2)
    const necesitaDetalle = respuestas.calificacion <= 3 || aspectoConProblema
    const mostrarCategorias = necesitaDetalle || mostrarOpcionesMejora || respuestas.categorias.some(c => c !== 'ninguno')
    const categoriasDinamicas = useMemo(() => categoriasVisibles.filter(c => {
        if (respuestas.calificacion <= 3) return true
        if (['inocuidad', 'otros', 'ninguno'].includes(c.codigo)) return true
        const aspecto = respuestas.aspectos[aspectoPorCategoria[c.codigo] ?? c.codigo]
        return typeof aspecto === 'number' && aspecto <= 3
    }), [categoriasVisibles, respuestas.calificacion, respuestas.aspectos])
    const categoriasPorGrupo = grupos.map(g => ({ ...g, opciones: categoriasDinamicas.filter(c => g.codigos.includes(c.codigo)) }))
    const extras = categoriasDinamicas.filter(c => !grupos.some(g => g.codigos.includes(c.codigo)))
    if (extras.length) categoriasPorGrupo.push({ titulo: 'Más opciones', codigos: [], opciones: extras })

    function avanzar() {
        setErrorEnvio('')
        if (paso === 1) {
            if (!respuestas.calificacion) { setErrorEnvio('Elegí de una a cinco estrellas para continuar.'); return }
            if (!modalidad) { setErrorEnvio('Elegí cómo recibiste tu pedido.'); return }
            if (modalidad === 'RETIRO' && !sucursalDefinida && respuestas.ubicacionId === undefined) { setErrorEnvio('Elegí una sucursal o indicá que no la recordás.'); return }
        }
        setPaso(p => Math.min(4, p + 1))
    }

    async function enviar() {
        if (!contexto || !acceso || enviando) return
        if (!respuestas.recompra) { setErrorEnvio('Indicá si volverías a elegirnos antes de enviar.'); return }
        if (respuestas.deseaContacto && !respuestas.usarPedido && (!respuestas.nombre.trim() || !respuestas.telefono.trim())) {
            setErrorEnvio('Ingresá tu nombre y teléfono para que podamos comunicarnos.'); return
        }
        if (!claveEnvio.current) claveEnvio.current = crypto.randomUUID().replace(/-/g, '')
        setEnviando(true)
        setErrorEnvio('')
        if (vistaPrevia) { setConfirmacion({ positiva: esConfirmacionPositiva(respuestas.calificacion), deseaContacto: respuestas.deseaContacto === true }); setEnviando(false); return }
        try {
            const response = await fetch('/api/voz-cliente/publico/enviar', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ acceso, contextoFirmado: contexto.contextoFirmado, claveEnvio: claveEnvio.current, calificacion: respuestas.calificacion,
                    ubicacionId: contexto.sucursal?.id ?? (contexto.sucursalTexto || modalidad === 'DELIVERY' ? null : respuestas.ubicacionId), modalidad,
                    aspectos: respuestas.aspectos, categorias: respuestas.categorias.filter(c => categoriasVisibles.some(v => v.codigo === c)),
                    detalle: mostrarDetalle ? respuestas.detalle : '',
                    comentario: respuestas.comentario, recompra: respuestas.recompra,
                    contacto: { desea: respuestas.deseaContacto === true, usarPedido: respuestas.usarPedido,
                        ...(respuestas.deseaContacto && !respuestas.usarPedido ? { nombre: respuestas.nombre, telefono: respuestas.telefono } : {}) } }) })
            const body = await response.json()
            if (!response.ok) {
                if ([404, 409, 410, 503].includes(response.status)) setErrorVista(errorPara(response.status, body.error ?? ''))
                else setErrorEnvio(body.error ?? 'No pudimos enviar tu opinión. Intentá nuevamente.')
                return
            }
            setConfirmacion({ positiva: body.positiva, deseaContacto: body.deseaContacto })
        } catch { setErrorEnvio('Se perdió la conexión. Tu respuesta sigue aquí; volvé a intentar cuando tengas señal.') }
        finally { setEnviando(false) }
    }

    function cambiarCategoria(codigo: string) {
        setRespuestas(r => ({ ...r, categorias: r.categorias.includes(codigo) ? r.categorias.filter(c => c !== codigo)
            : codigo === 'ninguno' ? ['ninguno'] : [...r.categorias.filter(c => c !== 'ninguno'), codigo] }))
    }

    return <main className={styles.fondo}>
        <div className={styles.contenedor}>
            <header className={styles.marca}><Image src="/images/logo.png" alt="Santa Catalina" width={78} height={78} priority unoptimized /><span>VOZ DEL CLIENTE</span></header>
            {cargando ? <section className={styles.tarjeta} aria-live="polite"><div className={styles.cargando} /> <p>Preparando el formulario…</p></section>
                : errorVista ? <section className={`${styles.tarjeta} ${styles.estado}`}>
                    <span className={styles.estadoIcono} aria-hidden="true">{errorVista.codigo === 'enviado' ? '♥' : '✦'}</span>
                    <p className={styles.sobreTitulo}>SANTA CATALINA</p><h1 ref={tituloRef} tabIndex={-1}>{errorVista.titulo}</h1>
                    <p>{errorVista.mensaje}</p>
                    {['conexion', 'servidor', 'desactualizado'].includes(errorVista.codigo) && <button className={styles.primario} onClick={() => errorVista.codigo === 'desactualizado' ? window.location.reload() : void cargar()}>Volver a intentar</button>}
                </section>
                    : confirmacion ? <section className={`${styles.tarjeta} ${styles.estado}`}>
                        <span className={styles.estadoIcono} aria-hidden="true">♥</span>
                        <p className={styles.sobreTitulo}>OPINIÓN RECIBIDA</p>
                        <h1 ref={tituloRef} tabIndex={-1}>{confirmacion.positiva ? '¡Muchas gracias por elegirnos! ❤️' : 'Gracias por contarnos tu experiencia.'}</h1>
                        <p>{confirmacion.positiva ? 'Nos alegra saber que disfrutaste tu experiencia con Santa Catalina. Gracias por ayudarnos a seguir creciendo.' : 'Lamentamos que no haya sido lo que esperabas. Tu opinión es muy importante y nos ayuda a identificar qué debemos mejorar.'}</p>
                        {confirmacion.deseaContacto && <p className={styles.confirmacionContacto}>Registramos tu solicitud para que nuestro equipo pueda comunicarse con vos.</p>}
                    </section>
                        : contexto && <>
                            <div className={styles.progreso} aria-label={`Paso ${paso} de 4`}>
                                <div className={styles.progresoArriba}><span>PASO {paso} DE 4</span><span>{['', 'Tu experiencia', 'Los detalles', 'Mejoras', 'Para terminar'][paso]}</span></div>
                                <div className={styles.barra}><div style={{ width: `${paso * 25}%` }} /></div>
                            </div>
                            <section className={styles.tarjeta}>
                                {paso === 1 && <>
                                    <p className={styles.sobreTitulo}>QUEREMOS ESCUCHARTE</p>
                                    <h1 ref={tituloRef} tabIndex={-1}>{pregunta('general')?.texto ?? '¿Cómo fue tu experiencia con Santa Catalina?'}</h1>
                                    <p className={styles.intro}>Tu opinión nos ayuda a seguir mejorando. Queremos escucharte.</p>
                                    {contexto.referenciaPedido && <div className={styles.pedido}>
                                        <span>Tu pedido</span><strong>#{contexto.referenciaPedido}</strong>
                                        {contexto.fechaCompra && <span>Compra: {contexto.fechaCompra.split('-').reverse().join('/')}</span>}
                                        {contexto.canal && <span>Canal: {contexto.canal}</span>}
                                    </div>}
                                    <div className={styles.separador} />
                                    <fieldset className={styles.campo}><legend>Tu calificación general <span className={styles.requerido}>*</span></legend>
                                        <Estrellas valor={respuestas.calificacion} cambiar={valor => setRespuestas(r => ({ ...r, calificacion: valor }))} etiqueta="Calificación general" />
                                        <span className={styles.descripcionEstrella} aria-live="polite">{descripciones[respuestas.calificacion] || 'Elegí entre una y cinco estrellas'}</span>
                                    </fieldset>
                                    <fieldset className={styles.campo}><legend>¿Retiraste tu pedido o pediste envío? <span className={styles.requerido}>*</span></legend>
                                        {contexto.modalidad ? <div className={styles.datoFijo}>{contexto.modalidad === 'RETIRO' ? 'Retiré en el local' : 'Pedí envío a domicilio'}</div>
                                            : <div className={styles.opcionesEnLinea}>{([['RETIRO', 'Retiré en el local'], ['DELIVERY', 'Pedí envío a domicilio']] as const).map(([valor, etiqueta]) =>
                                                <button key={valor} type="button" className={`${styles.opcion} ${respuestas.modalidad === valor ? styles.elegida : ''}`} aria-pressed={respuestas.modalidad === valor} onClick={() => setRespuestas(r => ({ ...r, modalidad: valor,
                                                    ubicacionId: valor === 'DELIVERY' ? undefined : r.ubicacionId,
                                                    categorias: r.categorias.filter(c => c !== (valor === 'DELIVERY' ? 'demora_retiro' : 'demora_entrega')) }))}>{etiqueta}</button>)}</div>}
                                    </fieldset>
                                    {modalidad === 'RETIRO' && <fieldset className={styles.campo}><legend>¿En qué sucursal retiraste tu pedido?</legend>
                                        {sucursalDefinida ? <div className={styles.datoFijo}>{contexto.sucursal?.nombre ?? contexto.sucursalTexto}</div>
                                            : <div className={styles.opcionesVertical}>
                                                {contexto.sucursales.map(s => <button key={s.id} type="button" className={`${styles.opcion} ${respuestas.ubicacionId === s.id ? styles.elegida : ''}`} aria-pressed={respuestas.ubicacionId === s.id} onClick={() => setRespuestas(r => ({ ...r, ubicacionId: s.id }))}>{s.nombre}</button>)}
                                                <button type="button" className={`${styles.opcion} ${respuestas.ubicacionId === null ? styles.elegida : ''}`} aria-pressed={respuestas.ubicacionId === null} onClick={() => setRespuestas(r => ({ ...r, ubicacionId: null }))}>No recuerdo</button>
                                            </div>}
                                    </fieldset>}
                                </>}
                                {paso === 2 && <>
                                    <p className={styles.sobreTitulo}>UN POCO MÁS DE DETALLE</p>
                                    <h1 ref={tituloRef} tabIndex={-1}>¿Cómo calificarías los siguientes aspectos?</h1>
                                    <p className={styles.intro}>Respondé sólo los que quieras. También podés omitir este paso.</p>
                                    <div className={styles.aspectos}>{aspectos.map(p => <div key={p.id} className={styles.aspecto}>
                                        <span className={styles.aspectoNombre}>{p.texto}</span>
                                        <div className={styles.aspectoControles}><Estrellas compactas valor={typeof respuestas.aspectos[p.codigo] === 'number' ? respuestas.aspectos[p.codigo] as number : 0} etiqueta={p.texto} cambiar={valor => setRespuestas(r => ({ ...r, aspectos: { ...r.aspectos, [p.codigo]: valor } }))} />
                                            <button type="button" className={`${styles.noAplica} ${respuestas.aspectos[p.codigo] === 'NO_APLICA' ? styles.elegida : ''}`} aria-pressed={respuestas.aspectos[p.codigo] === 'NO_APLICA'} onClick={() => setRespuestas(r => ({ ...r, aspectos: { ...r.aspectos, [p.codigo]: 'NO_APLICA' } }))}>No aplica</button></div>
                                    </div>)}</div>
                                </>}
                                {paso === 3 && <>
                                    <p className={styles.sobreTitulo}>TU OPINIÓN NOS AYUDA</p>
                                    <h1 ref={tituloRef} tabIndex={-1}>{pregunta('mejoras')?.texto ?? '¿Hay algo que podamos mejorar?'}</h1>
                                    <p className={styles.intro}>{necesitaDetalle ? 'Si hubo algún inconveniente, elegí los temas que correspondan. También podés continuar sin elegir ninguno.' : 'Nos alegra tu buena calificación. ¿Hubo algo puntual que podamos mejorar?'}</p>
                                    {!necesitaDetalle && <div className={styles.opcionesEnLinea}>
                                        <button type="button" className={`${styles.opcion} ${mostrarCategorias ? styles.elegida : ''}`} aria-pressed={mostrarCategorias} onClick={() => { setMostrarOpcionesMejora(true); setRespuestas(r => ({ ...r, categorias: r.categorias.filter(c => c !== 'ninguno') })) }}>Sí, quiero señalar una mejora</button>
                                        <button type="button" className={`${styles.opcion} ${respuestas.categorias.includes('ninguno') ? styles.elegida : ''}`} aria-pressed={respuestas.categorias.includes('ninguno')} onClick={() => { setMostrarOpcionesMejora(false); setRespuestas(r => ({ ...r, categorias: ['ninguno'] })) }}>No, todo estuvo bien</button>
                                    </div>}
                                    {mostrarCategorias && <div className={styles.grupos}>{categoriasPorGrupo.filter(g => g.opciones.length).map(g => <div key={g.titulo} className={styles.grupo}>
                                        <h2>{g.titulo}</h2><div className={styles.chips}>{g.opciones.map(c => <button key={c.id} type="button" className={`${styles.chip} ${respuestas.categorias.includes(c.codigo) ? styles.chipElegido : ''}`}
                                            aria-pressed={respuestas.categorias.includes(c.codigo)} onClick={() => cambiarCategoria(c.codigo)}>{nombreCategoria(c.codigo, modalidad, contexto?.canal) ?? c.nombre}</button>)}</div>
                                    </div>)}</div>}
                                    {mostrarDetalle && <label className={styles.textoCampo}>{pregunta('motivo_disconformidad')?.texto ?? '¿Podrías contarnos un poco más sobre lo sucedido?'} <span>Opcional</span>
                                        <textarea value={respuestas.detalle} maxLength={2000} rows={3} placeholder="Contanos sólo lo que te resulte importante" onChange={e => setRespuestas(r => ({ ...r, detalle: e.target.value }))} />
                                    </label>}
                                    {!mostrarDetalle && (necesitaDetalle || mostrarCategorias) && <label className={styles.textoCampo}>¿Querés contarnos algo más? <span>Opcional</span>
                                        <textarea value={respuestas.comentario} maxLength={4000} rows={3} placeholder="Tu mensaje para nuestro equipo" onChange={e => setRespuestas(r => ({ ...r, comentario: e.target.value }))} />
                                    </label>}
                                </>}
                                {paso === 4 && <>
                                    <p className={styles.sobreTitulo}>PARA TERMINAR</p>
                                    <h1 ref={tituloRef} tabIndex={-1}>Un último momento</h1>
                                    <fieldset className={styles.campo}><legend>{pregunta('recompra')?.texto ?? '¿Volverías a elegirnos?'} <span className={styles.requerido}>*</span></legend>
                                        <div className={styles.opcionesEnLinea}>{([['SI', 'Sí, sin dudas'], ['TAL_VEZ', 'Tal vez'], ['NO', 'No']] as const).map(([valor, etiqueta]) => <button key={valor} type="button" className={`${styles.opcion} ${respuestas.recompra === valor ? styles.elegida : ''}`} aria-pressed={respuestas.recompra === valor} onClick={() => setRespuestas(r => ({ ...r, recompra: valor }))}>{etiqueta}</button>)}</div>
                                    </fieldset>
                                    <label className={styles.textoCampo}>{pregunta('comentario')?.texto ?? '¿Hay algo más que quieras contarnos?'} <span>Opcional</span>
                                        <textarea value={respuestas.comentario} maxLength={4000} rows={3} placeholder="Tu mensaje para nuestro equipo" onChange={e => setRespuestas(r => ({ ...r, comentario: e.target.value }))} />
                                    </label>
                                    <fieldset className={styles.campo}><legend>{pregunta('contacto')?.texto ?? '¿Te gustaría que nos comuniquemos con vos?'} <span>Opcional</span></legend>
                                        <div className={styles.opcionesEnLinea}>{([['si', 'Sí'], ['no', 'No']] as const).map(([valor, etiqueta]) => <button key={valor} type="button" className={`${styles.opcion} ${respuestas.deseaContacto === (valor === 'si') ? styles.elegida : ''}`} aria-pressed={respuestas.deseaContacto === (valor === 'si')} onClick={() => setRespuestas(r => ({ ...r, deseaContacto: valor === 'si', usarPedido: false }))}>{etiqueta}</button>)}</div>
                                    </fieldset>
                                    {respuestas.deseaContacto && <div className={styles.contacto}>
                                        {contexto.tieneContactoPedido && <label className={styles.consentimiento}><input type="checkbox" checked={respuestas.usarPedido} onChange={e => setRespuestas(r => ({ ...r, usarPedido: e.target.checked }))} />
                                            Autorizo a Santa Catalina a utilizar los datos de contacto asociados a mi pedido para comunicarse conmigo por esta opinión.</label>}
                                        {!respuestas.usarPedido && <div className={styles.dosCampos}>
                                            <label className={styles.textoCampo}>Tu nombre<input autoComplete="name" maxLength={150} value={respuestas.nombre} onChange={e => setRespuestas(r => ({ ...r, nombre: e.target.value }))} /></label>
                                            <label className={styles.textoCampo}>Tu teléfono<input type="tel" inputMode="tel" autoComplete="tel" maxLength={50} value={respuestas.telefono} onChange={e => setRespuestas(r => ({ ...r, telefono: e.target.value }))} /></label>
                                        </div>}
                                    </div>}
                                    <p className={styles.privacidad}>Tu opinión es privada y será utilizada por nuestro equipo para mejorar nuestros productos y servicios.</p>
                                </>}
                                {errorEnvio && <p className={styles.error} role="alert">{errorEnvio}</p>}
                                <div className={styles.navegacion}>
                                    {paso > 1 && <button type="button" className={styles.atras} onClick={() => { setErrorEnvio(''); setPaso(p => p - 1) }}>← Volver</button>}
                                    {paso < 4 ? <button type="button" className={styles.primario} onClick={avanzar}>{paso === 2 || paso === 3 ? 'Continuar' : 'Siguiente'} <span aria-hidden="true">→</span></button>
                                        : <button type="button" className={styles.primario} disabled={enviando} onClick={() => void enviar()}>{enviando ? 'Enviando…' : 'Enviar mi opinión'} <span aria-hidden="true">♥</span></button>}
                                </div>
                            </section>
                        </>}
            <footer className={styles.pie}>Hecho con cuidado por Santa Catalina · Tu opinión queda entre nosotros</footer>
        </div>
    </main>
}
