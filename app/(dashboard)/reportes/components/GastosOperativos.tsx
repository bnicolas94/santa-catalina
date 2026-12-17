'use client'

import { useState } from 'react'
import { toast } from 'react-hot-toast'
import { resumenOperativo } from '@/lib/reportes/gastos-operativos'
import type { Ganancia } from '@/lib/services/reportes-ganancia'

const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export default function GastosOperativos({ categorias, admin, alGuardar }: {
    categorias: Ganancia['categorias']; admin: boolean; alGuardar: () => void
}) {
    const [buscar, setBuscar] = useState('')
    const [filtro, setFiltro] = useState('movimientos')
    const [seleccion, setSeleccion] = useState(new Set<string>())
    const [guardando, setGuardando] = useState(false)
    const [error, setError] = useState('')
    const cambios = categorias.filter(c => seleccion.has(c.id)).map(c => ({ id: c.id, esOperativo: !c.esOperativo }))
    const resumen = resumenOperativo(categorias, cambios)
    const visibles = categorias.filter(c => normalizar(c.nombre).includes(normalizar(buscar.trim())) &&
        (filtro === 'todas' || (filtro === 'movimientos' && c.cantidad > 0) ||
            (filtro === 'cambios' && seleccion.has(c.id)) ||
            (filtro === 'incluidas' && c.esOperativo) || (filtro === 'excluidas' && !c.esOperativo)))

    async function guardar() {
        if (!confirm('¿Guardar la clasificación de ' + cambios.length + ' categorías para todas las sedes y todos los períodos, incluidos los anteriores?')) return
        setGuardando(true)
        setError('')
        try {
            const res = await fetch('/api/reportes/categorias', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cambios }),
            })
            const data = await res.json()
            if (!res.ok || !data.success) {
                setError(data.error || 'No se pudo guardar.')
                return
            }
            toast.success('Clasificación de gastos guardada')
            alGuardar()
        } catch {
            setError('No se pudo confirmar el guardado. Actualizá el reporte para verificarlo.')
        } finally {
            setGuardando(false)
        }
    }

    return <details open id="gastos-operativos" style={{ margin: '16px 0', padding: 14, border: '1px solid var(--color-gray-200)', borderRadius: 10 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 650 }}>Desglose de gastos operativos{cambios.length > 0 && ' · Cambios sin guardar'}</summary>
        <p style={{ margin: '12px 0' }}>Las categorías marcadas se descuentan de Ganancia. Los importes corresponden al período y la sede elegidos. Se excluyen las compras de stock para evitar descontar dos veces la mercadería.</p>
        {admin && <p><strong>La clasificación se aplica a todas las sedes y períodos, incluso los anteriores.</strong> Revisá los cambios antes de guardar. Al cambiar los filtros del reporte se descartan los cambios pendientes.</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '14px 0' }}>
            <input type="search" className="form-input" style={{ flex: '1 1 180px' }} aria-label="Buscar categoría" placeholder="Buscar categoría" value={buscar} onChange={e => setBuscar(e.target.value)} />
            <select className="form-select" style={{ width: 'auto' }} value={filtro} aria-label="Filtrar categorías" onChange={e => setFiltro(e.target.value)}>
                <option value="todas">Todas las categorías</option>
                <option value="movimientos">Con gastos en el período</option>
                <option value="incluidas">Incluidas actualmente</option>
                <option value="excluidas">Excluidas actualmente</option>
                {admin && <option value="cambios">Cambios pendientes</option>}
            </select>
        </div>
        <div>
            {!visibles.length && <p>No hay categorías para este filtro.</p>}
            {visibles.map(c => {
                const marcada = seleccion.has(c.id) ? !c.esOperativo : c.esOperativo
                return <div key={c.id}><label style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
                    padding: '10px 6px', borderBottom: '1px solid var(--color-gray-200)', background: seleccion.has(c.id) ? 'var(--color-gray-100)' : undefined }}>
                    {admin && <input type="checkbox" disabled={guardando} checked={marcada} onChange={() => {
                        const nueva = new Set(seleccion)
                        if (nueva.has(c.id)) nueva.delete(c.id)
                        else nueva.add(c.id)
                        setSeleccion(nueva)
                    }} />}
                    <span style={{ flex: '1 1 150px' }}>{c.nombre}{!c.activo && ' (inactiva)'}
                        <small style={{ display: 'block' }}>{marcada ? 'Se descuenta' : 'No se descuenta'} · {c.cantidad} registros{seleccion.has(c.id) && ' · Sin guardar'}</small>
                    </span>
                    <strong>{moneda.format(c.monto)}</strong>
                </label>
                {c.registros.length > 0 && <details style={{ padding: '6px 6px 14px' }}>
                    <summary style={{ cursor: 'pointer' }}>Ver {c.cantidad} gastos de {c.nombre}</summary>
                    <div style={{ overflowX: 'auto', maxHeight: 400, marginTop: 10 }}>
                        <table className="table">
                            <caption style={{ textAlign: 'left' }}>{c.nombre} · {moneda.format(c.monto)} · {c.esOperativo ? 'Incluido en el cálculo actual' : 'Excluido del cálculo actual'}</caption>
                            <thead><tr><th>Fecha</th><th>Concepto</th><th>Sede</th><th style={{ textAlign: 'right' }}>Importe</th></tr></thead>
                            <tbody>{c.registros.map(g => <tr key={g.id}>
                                <td style={{ whiteSpace: 'nowrap' }}>{g.fecha.split('-').reverse().join('/')}</td>
                                <td style={{ minWidth: 180, overflowWrap: 'anywhere' }}>{g.descripcion || 'Sin descripción'}</td>
                                <td>{g.sede}</td><td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{moneda.format(g.monto)}</td>
                            </tr>)}</tbody>
                            <tfoot><tr><th colSpan={3}>Total {c.nombre}</th><th style={{ textAlign: 'right' }}>{moneda.format(c.monto)}</th></tr></tfoot>
                        </table>
                    </div>
                </details>}
                </div>
            })}
        </div>
        <div aria-live="polite" style={{ marginTop: 14 }}>
            {cambios.length > 0 && <strong>Vista previa · {cambios.length} cambios pendientes</strong>}
            <p>Gastos incluidos {moneda.format(resumen.gastos)} · Excluidos {moneda.format(resumen.excluidos)}</p>
            {cambios.length > 0 && <p>Variación del resultado del período <strong>{resumen.impacto > 0 && '+'}{moneda.format(resumen.impacto)}</strong></p>}
        </div>
        {error && <p role="alert">{error}</p>}
        {admin && cambios.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <button className="btn btn-primary" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
            <button className="btn btn-secondary" disabled={guardando} onClick={() => { setSeleccion(new Set()); setError('') }}>Descartar</button>
        </div>}
    </details>
}
