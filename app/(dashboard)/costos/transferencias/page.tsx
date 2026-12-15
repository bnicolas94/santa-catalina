'use client'

import Link from 'next/link'
import { useSession } from 'next-auth/react'
import BorradoresTransferencia from '@/components/layout/BorradoresTransferencia'
import { claveBorradores, type BorradorTransferencia } from '@/lib/borrador-transferencia'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type Ubicacion = { id: string; nombre: string; tipo: string }
type Insumo = { id: string; nombre: string; unidadMedida: string; stocks: { ubicacionId: string; cantidad: number }[] }
type Transferencia = {
    id: string
    fecha: string
    observaciones: string | null
    origen: { id: string; nombre: string }
    destino: { id: string; nombre: string }
    registradoPor: { nombre: string; apellido: string | null } | null
    detalles: { id: string; cantidad: number; costoUnitario: number; insumo: { id: string; nombre: string; unidadMedida: string } }[]
}
type Datos = { ubicaciones: Ubicacion[]; insumos: Insumo[]; transferencias: Transferencia[] }
type RenglonForm = { insumoId: string; cantidad: string }

const numero = (valor: number) => valor.toLocaleString('es-AR', { maximumFractionDigits: 6 })
const pesos = (valor: number) => valor.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 })
const fechaArgentina = (valor: string) => new Date(valor).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })

export default function TransferenciasInsumoPage() {
    const { data: sesion } = useSession()
    const usuario = (sesion?.user as { id?: string } | undefined)?.id
    const [pendiente, marcarPendiente] = useState(false)
    const [datos, setDatos] = useState<Datos | null>(null)
    const [filtroSede, setFiltroSede] = useState('')
    const [buscarStock, setBuscarStock] = useState('')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [modal, setModal] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')
    const [origenId, setOrigenId] = useState('')
    const [destinoId, setDestinoId] = useState('')
    const [observaciones, setObservaciones] = useState('')
    const [renglones, setRenglones] = useState<RenglonForm[]>([{ insumoId: '', cantidad: '' }])

    const ultimaConsulta = useRef(0)
    const canalStock = useRef<BroadcastChannel | null>(null)
    const cargar = useCallback(async () => {
        const consulta = ++ultimaConsulta.current
        setLoading(true)
        try {
            const params = new URLSearchParams()
            if (filtroSede) params.set('ubicacionId', filtroSede)
            const response = await fetch(`/api/costos/transferencias?${params}`)
            const body = await response.json()
            if (!response.ok) throw new Error(body.error || 'No se pudieron cargar las transferencias')
            if (consulta === ultimaConsulta.current) setDatos(body)
        } catch (err) {
            if (consulta !== ultimaConsulta.current) return
            setError(err instanceof Error ? err.message : 'No se pudieron cargar las transferencias')
        } finally {
            if (consulta === ultimaConsulta.current) setLoading(false)
        }
    }, [filtroSede])

    useEffect(() => {
        void cargar()
        if (!('BroadcastChannel' in window)) return
        const canal = new BroadcastChannel('stock-insumos')
        canalStock.current = canal
        canal.onmessage = () => void cargar()
        return () => {
            canalStock.current = null
            canal.close()
        }
    }, [cargar])

    const stockOrigen = useMemo(() => new Map((datos?.insumos || []).map(insumo => [
        insumo.id, insumo.stocks.find(stock => stock.ubicacionId === origenId)?.cantidad || 0,
    ])), [datos, origenId])
    const stockSede = useMemo(() => !filtroSede ? [] : (datos?.insumos || [])
        .filter(insumo => insumo.nombre.toLocaleLowerCase('es').includes(buscarStock.toLocaleLowerCase('es')))
        .map(insumo => ({ ...insumo, cantidad: insumo.stocks.find(stock => stock.ubicacionId === filtroSede)?.cantidad || 0 })),
    [datos, filtroSede, buscarStock])

    function abrir() {
        marcarPendiente(false)
        const origen = filtroSede || datos?.ubicaciones[0]?.id || ''
        setOrigenId(origen)
        setDestinoId(datos?.ubicaciones.find(sede => sede.id !== origen)?.id || '')
        setObservaciones('')
        setRenglones([{ insumoId: '', cantidad: '' }])
        setError('')
        setSuccess('')
        setModal(true)
    }

    function guardarBorrador() {
        if (!usuario || saving) return
        if (!confirm('¿Guardar este formulario en este equipo sin mover stock? Incluye las observaciones.')) return
        try {
            if (!navigator.locks) throw new Error()
            const clave = claveBorradores(usuario) + Date.now() + '-' + crypto.randomUUID()
            localStorage.setItem(clave, JSON.stringify({ origenId, destinoId, observaciones, renglones }))
            setModal(false)
            setError('')
            setSuccess('Borrador guardado en este equipo. El stock no cambió.')
            document.dispatchEvent(new Event('transferencia-guardada'))
        } catch { setError('No se pudo guardar en el equipo. El formulario sigue abierto.') }
    }

    function retomar(b: BorradorTransferencia) {
        setOrigenId(b.origenId)
        setDestinoId(b.destinoId)
        setObservaciones(b.observaciones)
        setRenglones(b.renglones)
        setSuccess('')
        setError('')
        marcarPendiente(true)
        setModal(true)
        document.dispatchEvent(new Event('transferencia-retomada'))
        void cargar()
    }

    function cancelar() {
        if (saving || (pendiente && !confirm('¿Descartar el borrador retomado sin guardar?'))) return
        setModal(false)
        document.dispatchEvent(new Event('transferencia-guardada'))
    }

    function editarRenglon(index: number, patch: Partial<RenglonForm>) {
        setRenglones(actual => actual.map((item, position) => position === index ? { ...item, ...patch } : item))
    }

    async function registrar(event: React.FormEvent) {
        event.preventDefault()
        setSaving(true)
        setError('')
        try {
            const response = await fetch('/api/costos/transferencias', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ origenId, destinoId, observaciones,
                    renglones: renglones.map(item => ({ insumoId: item.insumoId, cantidad: Number(item.cantidad) })) }),
            })
            const body = await response.json()
            if (!response.ok) throw new Error(body.error || 'No se pudo registrar la transferencia')
            setModal(false)
            setSuccess('Transferencia registrada: egreso e ingreso aplicados al stock de cada sede.')
            document.dispatchEvent(new Event('transferencia-guardada'))
            canalStock.current?.postMessage('actualizar')
            await cargar()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo registrar la transferencia')
        } finally {
            setSaving(false)
        }
    }

    return (
        <div>
            <div className="page-header" style={{ alignItems: 'flex-start', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
                <div>
                    <h1>↔️ Transferencias de insumos</h1>
                    <p style={{ margin: '4px 0 0', color: 'var(--color-gray-500)' }}>Egresos de origen e ingresos en destino, con lista de insumos y costo de referencia.</p>
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                    <Link href="/costos" className="btn btn-outline">← Costos</Link>
                    <button className="btn btn-primary" onClick={abrir} disabled={!datos?.ubicaciones || datos.ubicaciones.length < 2}>+ Nueva transferencia</button>
                </div>
            </div>

            {!modal && usuario && datos && <BorradoresTransferencia usuario={usuario} sedes={datos.ubicaciones} recuperar={retomar} />}
            {success && <div className="toast toast-success">{success}</div>}
            {error && <div className="toast toast-error">{error}</div>}

            <div className="card" style={{ padding: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
                <div className="form-group" style={{ maxWidth: 340, margin: 0 }}>
                    <label className="form-label" htmlFor="filtro-sede">Sucursal</label>
                    <select className="form-select" id="filtro-sede" value={filtroSede} onChange={event => setFiltroSede(event.target.value)}>
                        <option value="">Todas las sedes</option>
                        {datos?.ubicaciones.map(sede => <option key={sede.id} value={sede.id}>{sede.nombre}</option>)}
                    </select>
                </div>
                <p style={{ color: 'var(--color-gray-500)', margin: 'var(--space-3) 0 0', fontSize: 'var(--text-sm)' }}>
                    La valuación es informativa. Una transferencia interna no genera un gasto, una compra ni cambia el stock global.
                </p>
            </div>

            {!loading && filtroSede && datos && <div className="card" style={{ padding: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-2)', marginBottom: 'var(--space-3)' }}>
                    <h2 style={{ margin: 0 }}>Stock actual · {datos.ubicaciones.find(sede => sede.id === filtroSede)?.nombre || 'Sede'}</h2>
                    <input className="form-input" type="search" aria-label="Buscar insumo en el stock" placeholder="Buscar insumo" value={buscarStock} onChange={event => setBuscarStock(event.target.value)} style={{ maxWidth: 280 }} />
                </div>
                <div style={{ maxHeight: 300, overflow: 'auto' }}>
                    <table className="table"><thead><tr><th>Insumo</th><th>Saldo del sistema</th></tr></thead>
                        <tbody>{stockSede.length ? stockSede.map(insumo => <tr key={insumo.id}><td>{insumo.nombre}</td><td>{numero(insumo.cantidad)} {insumo.unidadMedida}</td></tr>) :
                            <tr><td colSpan={2}>No hay insumos que coincidan.</td></tr>}</tbody>
                    </table>
                </div>
            </div>}

            {loading ? <div className="empty-state"><div className="spinner" /><p>Cargando transferencias...</p></div> :
                !datos?.transferencias.length ? <div className="empty-state"><p>Todavía no hay transferencias para esta sede.</p></div> :
                    <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
                        {datos.transferencias.map(transferencia => {
                            const total = transferencia.detalles.reduce((sum, item) => sum + item.cantidad * item.costoUnitario, 0)
                            return <div className="card" key={transferencia.id} style={{ padding: 'var(--space-4)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-3)', marginBottom: 'var(--space-3)' }}>
                                    <div>
                                        <strong>{fechaArgentina(transferencia.fecha)}</strong>
                                        <div style={{ color: 'var(--color-gray-500)', fontSize: 'var(--text-sm)' }}>
                                            {transferencia.registradoPor ? `${transferencia.registradoPor.nombre} ${transferencia.registradoPor.apellido || ''}`.trim() : 'Usuario anterior'}
                                            {' · '}{transferencia.id.slice(0, 8)}
                                        </div>
                                    </div>
                                    <strong>{pesos(total)} <span style={{ fontWeight: 400, color: 'var(--color-gray-500)' }}>valor de referencia</span></strong>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-2)', marginBottom: 'var(--space-3)' }}>
                                    <span className="badge" style={{ background: '#FEE2E2', color: '#991B1B' }}>Egreso · {transferencia.origen.nombre}</span>
                                    <span aria-hidden="true">→</span>
                                    <span className="badge" style={{ background: '#DCFCE7', color: '#166534' }}>Ingreso · {transferencia.destino.nombre}</span>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="table" style={{ margin: 0 }}>
                                        <thead><tr><th>Insumo</th><th>Cantidad</th><th>Costo unitario</th><th>Valor</th></tr></thead>
                                        <tbody>{transferencia.detalles.map(item => <tr key={item.id}>
                                            <td>{item.insumo.nombre}</td>
                                            <td>{numero(item.cantidad)} {item.insumo.unidadMedida}</td>
                                            <td>{pesos(item.costoUnitario)}</td>
                                            <td>{pesos(item.cantidad * item.costoUnitario)}</td>
                                        </tr>)}</tbody>
                                    </table>
                                </div>
                                {transferencia.observaciones && <p style={{ margin: 'var(--space-3) 0 0' }}>Observaciones: {transferencia.observaciones}</p>}
                            </div>
                        })}
                        {datos.transferencias.length === 100 && <p style={{ color: 'var(--color-gray-500)' }}>Se muestran las 100 transferencias más recientes.</p>}
                    </div>}

            {modal && <div className="modal-overlay" onClick={cancelar}>
                <div className="modal" onClick={event => event.stopPropagation()} style={{ maxWidth: 800, width: 'min(800px, 95vw)', maxHeight: '90vh', overflowY: 'auto' }}>
                    <div className="modal-header"><h2>{pendiente ? 'Revisar borrador' : 'Nueva transferencia'}</h2><button className="modal-close" type="button" onClick={cancelar} disabled={saving}>×</button></div>
                    <form onSubmit={registrar}>
                        <div className="modal-body">
                            <p style={{ marginTop: 0 }}>Al registrar, el stock se descuenta de origen y se acredita en destino de inmediato.</p>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 'var(--space-3)' }}>
                                <div className="form-group"><label className="form-label" htmlFor="transferencia-origen">Egreso de</label>
                                    <select id="transferencia-origen" className="form-select" value={origenId} onChange={event => {
                                        const nuevoOrigen = event.target.value
                                        setOrigenId(nuevoOrigen)
                                        if (destinoId === nuevoOrigen) setDestinoId('')
                                    }} required>
                                        <option value="">Seleccionar</option>{datos?.ubicaciones.map(sede => <option key={sede.id} value={sede.id}>{sede.nombre}</option>)}
                                    </select></div>
                                <div className="form-group"><label className="form-label" htmlFor="transferencia-destino">Ingreso en</label>
                                    <select id="transferencia-destino" className="form-select" value={destinoId} onChange={event => setDestinoId(event.target.value)} required>
                                        <option value="">Seleccionar</option>{datos?.ubicaciones.filter(sede => sede.id !== origenId).map(sede => <option key={sede.id} value={sede.id}>{sede.nombre}</option>)}
                                    </select></div>
                            </div>
                            <h3 style={{ margin: 'var(--space-2) 0' }}>Lista de insumos</h3>
                            {renglones.map((item, index) => {
                                const insumo = datos?.insumos.find(value => value.id === item.insumoId)
                                const disponible = item.insumoId ? stockOrigen.get(item.insumoId) || 0 : null
                                return <div key={index} style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) 140px auto', gap: 'var(--space-2)', alignItems: 'start', marginBottom: 'var(--space-3)' }}>
                                    <div><select className="form-select" aria-label={`Insumo ${index + 1}`} value={item.insumoId} onChange={event => editarRenglon(index, { insumoId: event.target.value })} required>
                                        <option value="">Seleccionar insumo</option>{datos?.insumos.filter(value => value.id === item.insumoId || !renglones.some(row => row.insumoId === value.id)).map(value =>
                                            <option key={value.id} value={value.id}>{value.nombre}</option>)}</select>
                                        {disponible !== null && <small style={{ color: 'var(--color-gray-500)' }}>Disponible: {numero(disponible)} {insumo?.unidadMedida}</small>}
                                    </div>
                                    <div><input className="form-input" type="number" min="0.000001" step="0.000001" max={disponible || undefined} placeholder="Cantidad" aria-label={`Cantidad ${index + 1}`} value={item.cantidad} onChange={event => editarRenglon(index, { cantidad: event.target.value })} required />
                                        {insumo && <small>{insumo.unidadMedida}</small>}</div>
                                    <button className="btn btn-outline" type="button" aria-label={`Quitar renglón ${index + 1}`} disabled={renglones.length === 1} onClick={() => setRenglones(actual => actual.filter((_, position) => position !== index))}>×</button>
                                </div>
                            })}
                            <button type="button" className="btn btn-outline" onClick={() => setRenglones(actual => [...actual, { insumoId: '', cantidad: '' }])} disabled={renglones.length >= 100 || renglones.length >= (datos?.insumos.length || 0)}>+ Agregar insumo</button>
                            <div className="form-group" style={{ marginTop: 'var(--space-4)' }}><label className="form-label" htmlFor="transferencia-obs">Observaciones</label>
                                <textarea id="transferencia-obs" className="form-input" value={observaciones} onChange={event => setObservaciones(event.target.value)} maxLength={500} rows={3} /></div>
                        </div>
                        <div className="modal-footer" style={{ flexWrap: 'wrap' }}><button className="btn btn-outline" type="button" onClick={cancelar} disabled={saving}>Cancelar</button>
                            {usuario && <button className="btn btn-outline" type="button" onClick={guardarBorrador} disabled={saving}>Guardar borrador</button>}
                            <button className="btn btn-primary" type="submit" disabled={saving || origenId === destinoId}>{saving ? 'Registrando...' : 'Registrar transferencia'}</button></div>
                    </form>
                </div>
            </div>}
        </div>
    )
}
