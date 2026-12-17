"use client"

import { getPrintLogos } from '@/lib/utils/printLogos'
import { useState, useEffect, useMemo, useCallback } from 'react'
import { buscarPersona } from '@/lib/rrhh/buscar-persona'
import { useSession } from 'next-auth/react'
import { imprimirRecibosLiquidacion, MODELOS_RECIBO, type ModeloRecibo } from '@/components/empleados/recibosLiquidacion'
import { CambiarCajaPagoButton } from '@/components/empleados/CambiarCajaPagoButton'
import { ordenarReportePagosAlfabeticamente, resumirPagosPorCaja, type PagoCajaReporte } from '@/lib/payroll/reportePagos'

interface ReportePagosModalProps {
    onClose: () => void
}

interface ReporteFila {
    id: string
    empleadoId?: string
    tipo: string
    manualData: Record<string, unknown> | null
    empleado: string
    empleadoDatos: {
        nombre: string
        apellido: string | null
        dni: string | null
        fechaIngreso: string | null
    }
    periodo: string
    fechaGeneracion: string
    horasExtras: number
    horasFeriado: number
    ajusteHorasExtras: number
    montoHorasExtras: number
    montoAjusteHorasExtras: number
    sueldoProporcional: number
    montoHorasNormales: number
    montoHorasFeriado: number
    totalBruto: number
    montoAdicionales: number
    descuentos: number
    totalNeto: number
    esMixtoEfectivo?: boolean
    estado?: string
    motivoAnulacion?: string | null
    anuladoAt?: string | null
    anuladoPor?: { id: string; nombre: string; apellido: string | null } | null
    movimientoCaja?: { id: string; cajaOrigen: string | null; estado: string } | null
    pagosCaja?: PagoCajaReporte[]
}

const formatearHoras = (horas: number) => horas.toLocaleString('es-AR', {
    maximumFractionDigits: 2,
})

export function ReportePagosModal({ onClose }: ReportePagosModalProps) {
    const { data: session } = useSession()
    const esAdmin = (session?.user as { rol?: string } | undefined)?.rol === 'ADMIN'
    const [fechaDesde, setFechaDesde] = useState(new Date().toISOString().split('T')[0])
    const [fechaHasta, setFechaHasta] = useState(new Date().toISOString().split('T')[0])
    const [datos, setDatos] = useState<ReporteFila[]>([])
    const [loading, setLoading] = useState(false)
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
    const [filtroNombre, setFiltroNombre] = useState('')
    const [modeloRecibo, setModeloRecibo] = useState<ModeloRecibo>('A')
    const [finalAAnular, setFinalAAnular] = useState<ReporteFila | null>(null)
    const [motivoAnulacion, setMotivoAnulacion] = useState('')
    const [anulando, setAnulando] = useState(false)
    const [errorAnulacion, setErrorAnulacion] = useState('')

    const fetchReporte = useCallback(async () => {
        setLoading(true)
        setSelectedIds(new Set())
        try {
            const res = await fetch(`/api/liquidaciones/reporte?desde=${fechaDesde}&hasta=${fechaHasta}`)
            if (res.ok) {
                const json = await res.json()
                setDatos(json)
            }
        } catch (error) {
            console.error('Error fetching reporte pagos:', error)
        } finally {
            setLoading(false)
        }
    }, [fechaDesde, fechaHasta])

    useEffect(() => {
        void fetchReporte()
    }, [fetchReporte])

    const datosOrdenados = useMemo(() => ordenarReportePagosAlfabeticamente(datos), [datos])

    const filteredDatos = useMemo(() => {
        if (!filtroNombre) return datosOrdenados
        const coincide = buscarPersona(filtroNombre)
        return datosOrdenados.filter(d => coincide(d.empleado, d.empleadoDatos?.dni))
    }, [datosOrdenados, filtroNombre])

    const recibosImprimibles = filteredDatos.filter(d => d.estado !== 'anulado' && (!d.esMixtoEfectivo || d.totalNeto > 0))

    const toggleSelect = (id: string) => {
        const fila = datos.find(d => d.id === id)
        if (!fila || (fila.esMixtoEfectivo && fila.totalNeto <= 0)) return
        const next = new Set(selectedIds)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        setSelectedIds(next)
    }

    const toggleSelectAll = () => {
        if (recibosImprimibles.length > 0 && recibosImprimibles.every(d => selectedIds.has(d.id))) {
            setSelectedIds(new Set())
        } else {
            setSelectedIds(new Set(recibosImprimibles.map(d => d.id)))
        }
    }

    const datosVigentes = datosOrdenados.filter(fila => fila.estado !== 'anulado')
    const totalGeneral = datosVigentes.reduce((acc, curr) => acc + curr.totalNeto, 0)
    const resumenPorCaja = useMemo(() => resumirPagosPorCaja(datosOrdenados), [datosOrdenados])
    const totalPorCaja = resumenPorCaja.reduce((total, caja) => total + caja.monto, 0)

    const confirmarAnulacionFinal = async () => {
        if (!finalAAnular) return
        setAnulando(true)
        setErrorAnulacion('')
        try {
            const res = await fetch(`/api/liquidaciones-finales/${finalAAnular.id}/anular`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ motivo: motivoAnulacion }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'No se pudo anular la liquidación final.')
            setFinalAAnular(null)
            setMotivoAnulacion('')
            await fetchReporte()
        } catch (error) {
            setErrorAnulacion(error instanceof Error ? error.message : 'No se pudo anular la liquidación final.')
        } finally {
            setAnulando(false)
        }
    }

    const handlePrint = async () => {
        const dImp = new Date()
        const fDesdeStr = fechaDesde.split('-').reverse().join('/')
        const fHastaStr = fechaHasta.split('-').reverse().join('/')

        const { logo: logoBase64 } = await getPrintLogos()

        const html = `
            <html>
            <head>
                <title>Reporte de Pagos</title>
                <style>
                    @page { size: A4 portrait; margin: 15mm; }
                    body { font-family: Arial, sans-serif; line-height: 1.4; color: #000; font-size: 11pt; }
                    .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #000; padding-bottom: 10px; }
                    .title { font-size: 16pt; font-weight: bold; margin-bottom: 5px; }
                    .subtitle { font-size: 12pt; color: #444; }
                    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                    th, td { border: 1px solid #ccc; padding: 8px; text-align: left; }
                    th { background-color: #f5f5f5; font-weight: bold; }
                    .number { text-align: right; }
                    .total-row { font-weight: bold; background-color: #eaeaea; }
                    .total-box { border: 2px solid #000; padding: 15px; width: 300px; margin-left: auto; text-align: right; font-size: 14pt; background-color: #f9f9f9; }
                    .resumen-cajas { margin: 0 0 18px; }
                    .resumen-cajas h2 { font-size: 12pt; margin: 0 0 7px; }
                    .resumen-cajas table { margin-bottom: 0; }
                    @media print { 
                        .no-print { display: none; } 
                        * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                    }
                </style>
            </head>
            <body>
                <div class="header" style="display: flex; justify-content: space-between; align-items: flex-start; text-align: left;">
                    <img src="${logoBase64}" style="height: 60px;" />
                    <div style="text-align: right;">
                        <div class="title">REPORTE DE PAGOS</div>
                        <div class="subtitle">Período: ${fDesdeStr} al ${fHastaStr}</div>
                        <div style="font-size: 9pt;">Generado el ${dImp.toLocaleString('es-AR')}</div>
                    </div>
                </div>

                <div class="resumen-cajas">
                    <h2>Pagos por caja de origen</h2>
                    <table>
                        <thead><tr><th>Caja</th><th class="number">Empleados</th><th class="number">Total pagado</th></tr></thead>
                        <tbody>${resumenPorCaja.length > 0 ? resumenPorCaja.map(caja => `<tr><td>${caja.nombreCaja}</td><td class="number">${caja.empleados}</td><td class="number">$${caja.monto.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>`).join('') : '<tr><td colspan="3">Sin pagos en el período.</td></tr>'}</tbody>
                    </table>
                </div>

                <table>
                    <thead>
                        <tr>
                            <th>N°</th>
                            <th>Empleado</th>
                            <th>Período Disp.</th>
                            <th class="number">Hs. Ext.</th>
                            <th class="number">Hs. ajuste / adeudadas</th>
                            <th class="number">Monto Ext. ($)</th>
                            <th class="number">Bruto ($)</th>
                            <th class="number">Descuentos ($)</th>
                            <th class="number">Neto a Pagar ($)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${datosVigentes.length > 0 ? datosVigentes.map((row, i) => `
                            <tr>
                                <td>${i + 1}</td>
                                <td>${row.empleado}</td>
                                <td>${row.periodo}</td>
                                <td class="number">${formatearHoras(row.horasExtras)}</td>
                                <td class="number">${row.ajusteHorasExtras ? formatearHoras(row.ajusteHorasExtras) : '-'}</td>
                                <td class="number">${row.montoHorasExtras.toLocaleString('es-AR')}</td>
                                <td class="number">${row.totalBruto.toLocaleString('es-AR')}</td>
                                <td class="number">${row.descuentos.toLocaleString('es-AR')}</td>
                                <td class="number"><strong>${row.totalNeto.toLocaleString('es-AR')}</strong></td>
                            </tr>
                        `).join('') : '<tr><td colspan="9" style="text-align: center;">No hay recibos emitidos en este rango de fechas.</td></tr>'}
                    </tbody>
                </table>

                <div class="total-box">
                    TOTAL PAGADO EN EL PERÍODO:<br/>
                    <strong style="font-size: 18pt;">$${totalGeneral.toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</strong>
                </div>

                <script>
                    window.onload = () => {
                        const images = document.querySelectorAll('img');
                        let loaded = 0;
                        if (images.length === 0) return window.print();
                        images.forEach(img => {
                            if (img.complete) {
                                loaded++;
                                if (loaded === images.length) window.print();
                            } else {
                                img.addEventListener('load', () => {
                                    loaded++;
                                    if (loaded === images.length) window.print();
                                });
                                img.addEventListener('error', () => {
                                    loaded++;
                                    if (loaded === images.length) window.print();
                                });
                            }
                        });
                    }
                </script>
            </body>
            </html>
        `
        const win = window.open('', '_blank')
        if (win) {
            win.document.write(html)
            win.document.close()
        }
    }

    const handlePrintReceipts = async () => {
        if (selectedIds.size === 0) return
        const selectedLiquidaciones = datosOrdenados.filter(d => selectedIds.has(d.id) && (!d.esMixtoEfectivo || d.totalNeto > 0))
        if (selectedLiquidaciones.length === 0) {
            window.alert('Los cierres seleccionados no tienen pagos en efectivo para respaldar con un recibo interno.')
            return
        }
        await imprimirRecibosLiquidacion(selectedLiquidaciones.map(liq => ({
            empleado: liq.empleadoDatos,
            periodo: liq.periodo,
            fechaGeneracion: liq.fechaGeneracion,
            tipo: liq.tipo,
            horasExtras: liq.horasExtras,
            horasFeriado: liq.horasFeriado,
            ajusteHorasExtras: liq.ajusteHorasExtras,
            sueldoProporcional: liq.sueldoProporcional,
            montoHorasNormales: liq.montoHorasNormales,
            montoHorasExtras: liq.montoHorasExtras,
            montoAjusteHorasExtras: liq.montoAjusteHorasExtras,
            montoHorasFeriado: liq.montoHorasFeriado,
            montoAdicionales: liq.montoAdicionales,
            descuentos: liq.descuentos,
            totalNeto: liq.totalNeto,
            desglose: liq.manualData,
        })), modeloRecibo)
    }

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '800px', width: '95%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
                <div className="modal-header">
                    <h2>🖨️ Reporte de Pagos</h2>
                    <button onClick={onClose} className="btn btn-ghost btn-icon">✕</button>
                </div>
                <div className="modal-body" style={{ overflowY: 'auto', flex: 1 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 'var(--space-4)', marginBottom: 'var(--space-6)', backgroundColor: 'var(--color-gray-50)', padding: 'var(--space-4)', borderRadius: 'var(--radius-lg)' }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">Desde:</label>
                            <input type="date" className="form-input" value={fechaDesde} onChange={e => setFechaDesde(e.target.value)} onClick={e => e.currentTarget.showPicker?.()} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">Hasta:</label>
                            <input type="date" className="form-input" value={fechaHasta} onChange={e => setFechaHasta(e.target.value)} onClick={e => e.currentTarget.showPicker?.()} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label className="form-label">Nombre, apellido o DNI:</label>
                            <input type="text" className="form-input" placeholder="Buscar empleado..." value={filtroNombre} onChange={e => setFiltroNombre(e.target.value)} />
                        </div>
                    </div>

                    {!loading && (
                        <section style={{ marginBottom: 'var(--space-5)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--space-3)', marginBottom: 'var(--space-2)' }}>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: 'var(--text-base)' }}>Pagos por caja de origen</h3>
                                    <p style={{ margin: '3px 0 0', color: 'var(--color-gray-500)', fontSize: 'var(--text-xs)' }}>Movimientos contables vigentes del período seleccionado.</p>
                                </div>
                                <strong style={{ color: 'var(--color-primary)', whiteSpace: 'nowrap' }}>${totalPorCaja.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--space-2)' }}>
                                {resumenPorCaja.length > 0 ? resumenPorCaja.map(caja => (
                                    <article key={caja.cajaOrigen || '__sin_caja__'} style={{ padding: 'var(--space-3)', border: `1px solid ${caja.cajaOrigen ? 'var(--color-gray-200)' : 'var(--color-warning)'}`, borderRadius: 'var(--radius-md)', background: caja.cajaOrigen ? 'white' : 'var(--color-warning-light)' }}>
                                        <div style={{ color: 'var(--color-gray-600)', fontSize: 'var(--text-xs)', minHeight: 30 }}>{caja.nombreCaja}</div>
                                        <strong style={{ display: 'block', marginTop: 3, fontSize: 'var(--text-lg)' }}>${caja.monto.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                                        <span style={{ color: 'var(--color-gray-500)', fontSize: '10px' }}>{caja.empleados} empleado{caja.empleados === 1 ? '' : 's'} · {caja.movimientos} pago{caja.movimientos === 1 ? '' : 's'}</span>
                                    </article>
                                )) : <div style={{ gridColumn: '1 / -1', padding: 'var(--space-4)', color: 'var(--color-gray-500)', textAlign: 'center', border: '1px dashed var(--color-gray-300)', borderRadius: 'var(--radius-md)' }}>No hay pagos registrados en este período.</div>}
                            </div>
                        </section>
                    )}

                    {loading ? (
                        <div className="empty-state" style={{ minHeight: '200px' }}>
                            <div className="spinner"></div>
                            <p>Cargando información monetaria...</p>
                        </div>
                    ) : (
                        <div className="table-container" style={{ maxHeight: '400px' }}>
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th style={{ width: '40px' }}>
                                            <input 
                                                type="checkbox" 
                                                checked={recibosImprimibles.length > 0 && recibosImprimibles.every(d => selectedIds.has(d.id))}
                                                onChange={toggleSelectAll} 
                                            />
                                        </th>
                                        <th>Empleado</th>
                                        <th style={{ textAlign: 'right' }}>Hs extras / adeudadas</th>
                                        <th style={{ textAlign: 'right' }}>Ingresos ($)</th>
                                        <th style={{ textAlign: 'right' }}>Descuentos ($)</th>
                                        <th style={{ textAlign: 'right', fontWeight: 'bold' }}>Neto Final ($)</th>
                                        <th style={{ width: '190px', textAlign: 'right' }}>Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredDatos.length > 0 ? (
                                        filteredDatos.map(d => {
                                            const anulada = d.estado === 'anulado'
                                            const imprimible = !anulada && (!d.esMixtoEfectivo || d.totalNeto > 0)
                                            return (
                                            <tr key={d.id} onClick={() => toggleSelect(d.id)} style={{ cursor: imprimible ? 'pointer' : 'default', opacity: anulada ? .58 : imprimible ? 1 : .6 }}>
                                                <td>
                                                    <input 
                                                        type="checkbox" 
                                                        checked={selectedIds.has(d.id)} 
                                                        disabled={!imprimible}
                                                        onChange={(e) => { e.stopPropagation(); toggleSelect(d.id); }} 
                                                    />
                                                </td>
                                                <td>
                                                    <div style={{ fontWeight: 500 }}>{d.empleado}</div>
                                                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-gray-500)', display: 'flex', gap: '4px', alignItems: 'center' }}>
                                                        {d.periodo}
                                                        {(d.tipo === 'VACACIONES' || d.manualData?.esVacaciones === true || d.periodo.toLowerCase().includes('vacaciones')) && (
                                                            <span style={{ backgroundColor: 'var(--color-success-light)', color: 'var(--color-success)', padding: '0 4px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold' }}>VACACIONES</span>
                                                        )}
                                                        {d.tipo === 'FINAL' && (
                                                            <span style={{ backgroundColor: 'var(--color-danger-light)', color: 'var(--color-danger)', padding: '0 4px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold' }}>FINAL</span>
                                                        )}
                                                        {anulada && (
                                                            <span style={{ backgroundColor: 'var(--color-danger-bg)', color: 'var(--color-danger)', padding: '0 4px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold' }}>ANULADA</span>
                                                        )}
                                                        {d.tipo === 'HORAS_EXTRAS_ADEUDADAS' && (
                                                            <span style={{ backgroundColor: 'var(--color-warning-light)', color: 'var(--color-warning)', padding: '0 4px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold' }}>HS. ADEUDADAS</span>
                                                        )}
                                                        {d.tipo === 'FERIADO_ADEUDADO' && (
                                                            <span style={{ backgroundColor: '#fff7ed', color: '#c2410c', padding: '0 4px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold' }}>FERIADO ADEUDADO</span>
                                                        )}
                                                        {d.esMixtoEfectivo && (
                                                            <span style={{ backgroundColor: 'var(--color-info-bg)', color: 'var(--color-info)', padding: '0 4px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold' }}>MIXTO · SÓLO EFECTIVO</span>
                                                        )}
                                                        {d.esMixtoEfectivo && !imprimible && (
                                                            <span style={{ fontSize: '10px' }}>Sin comprobante interno</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    {d.horasExtras !== 0 && <div>{formatearHoras(d.horasExtras)} h semana · ${(d.montoHorasExtras - (d.montoAjusteHorasExtras || 0)).toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })}</div>}
                                                    {d.ajusteHorasExtras !== 0 && <div style={{ color: 'var(--color-warning)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>{formatearHoras(d.ajusteHorasExtras)} h ajuste/adeudadas · {(d.montoAjusteHorasExtras || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })}</div>}
                                                    {d.horasExtras === 0 && d.ajusteHorasExtras === 0 && '-'}
                                                </td>
                                                <td style={{ textAlign: 'right' }}>${d.totalBruto.toLocaleString('es-AR')}</td>
                                                <td style={{ textAlign: 'right', color: d.descuentos > 0 ? 'var(--color-danger)' : 'inherit' }}>
                                                    {d.descuentos > 0 ? `-$${d.descuentos.toLocaleString('es-AR')}` : '-'}
                                                </td>
                                                <td style={{ textAlign: 'right', fontWeight: 'bold', fontSize: 'var(--text-lg)' }}>
                                                    ${d.totalNeto.toLocaleString('es-AR')}
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    {esAdmin && d.tipo === 'FINAL' && !anulada && (
                                                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }} onClick={evento => evento.stopPropagation()}>
                                                            {d.movimientoCaja && (
                                                                <CambiarCajaPagoButton
                                                                    compact
                                                                    movimientoId={d.movimientoCaja.id}
                                                                    cajaActual={d.movimientoCaja.cajaOrigen}
                                                                    onSuccess={fetchReporte}
                                                                />
                                                            )}
                                                            <button
                                                                className="btn btn-ghost btn-sm"
                                                                style={{ color: 'var(--color-danger)' }}
                                                                onClick={() => {
                                                                    setFinalAAnular(d)
                                                                    setMotivoAnulacion('')
                                                                    setErrorAnulacion('')
                                                                }}
                                                            >
                                                                Anular
                                                            </button>
                                                        </div>
                                                    )}
                                                    {anulada && d.motivoAnulacion && (
                                                        <span title={d.motivoAnulacion} style={{ fontSize: 'var(--text-xs)', color: 'var(--color-gray-500)' }}>Ver motivo</span>
                                                    )}
                                                </td>
                                            </tr>
                                            )
                                        })
                                    ) : (
                                        <tr>
                                            <td colSpan={7} style={{ textAlign: 'center', padding: 'var(--space-8)' }}>
                                                No se encontraron recibos que coincidan con la búsqueda.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                                {datos.length > 0 && (
                                    <tfoot>
                                        <tr style={{ backgroundColor: 'var(--color-gray-50)', borderTop: '2px solid var(--color-gray-200)' }}>
                                            <td colSpan={6} style={{ textAlign: 'right', fontWeight: 'bold', padding: 'var(--space-4)' }}>
                                                Total pagado en el período:
                                            </td>
                                            <td style={{ textAlign: 'right', fontWeight: 'bold', fontSize: '1.4rem', color: 'var(--color-primary)', padding: 'var(--space-4)' }}>
                                                ${totalGeneral.toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                                            </td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    )}
                </div>
                <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-end', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                    <button className="btn btn-outline" onClick={onClose}>Cerrar</button>
                    <label style={{ display: 'grid', gap: '4px', minWidth: '210px' }}>
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-gray-600)', fontWeight: 600 }}>Modelo de recibo</span>
                        <select className="form-select" value={modeloRecibo} onChange={e => setModeloRecibo(e.target.value as ModeloRecibo)}>
                            {MODELOS_RECIBO.map(modelo => <option key={modelo.value} value={modelo.value}>{modelo.label}</option>)}
                        </select>
                    </label>
                    <button className="btn btn-outline" onClick={handlePrintReceipts} disabled={loading || selectedIds.size === 0}>
                        🖨️ Imprimir Recibos Seleccionados ({selectedIds.size})
                    </button>
                    <button className="btn btn-primary" onClick={handlePrint} disabled={loading || datos.length === 0}>
                        📄 Planilla Resumen
                    </button>
                </div>
            </div>
            {finalAAnular && (
                <div className="modal-overlay" onClick={() => !anulando && setFinalAAnular(null)} style={{ zIndex: 2100 }}>
                    <div className="modal" onClick={evento => evento.stopPropagation()} style={{ width: '95%', maxWidth: '520px' }}>
                        <div className="modal-header">
                            <div>
                                <h3 style={{ margin: 0, color: 'var(--color-danger)' }}>Anular liquidación final</h3>
                                <p style={{ margin: '5px 0 0', color: 'var(--color-gray-500)', fontSize: 'var(--text-sm)' }}>{finalAAnular.empleado}</p>
                            </div>
                            <button className="btn btn-ghost btn-icon" disabled={anulando} onClick={() => setFinalAAnular(null)}>✕</button>
                        </div>
                        <div className="modal-body">
                            <div style={{ padding: 'var(--space-3)', background: 'var(--color-warning-light)', borderRadius: 'var(--radius-md)', marginBottom: 'var(--space-4)', fontSize: 'var(--text-sm)' }}>
                                Se conservará el comprobante como anulado, se devolverá <strong>${finalAAnular.totalNeto.toLocaleString('es-AR')}</strong> a la caja original y se reactivará al empleado si no existe otra liquidación final vigente.
                            </div>
                            <label className="form-label" htmlFor="motivo-anulacion-final">Motivo de la anulación</label>
                            <textarea
                                id="motivo-anulacion-final"
                                className="form-input"
                                rows={4}
                                maxLength={500}
                                value={motivoAnulacion}
                                onChange={evento => setMotivoAnulacion(evento.target.value)}
                                placeholder="Ej. Liquidación final cargada con una fecha incorrecta"
                                disabled={anulando}
                            />
                            <div style={{ marginTop: 4, color: 'var(--color-gray-500)', fontSize: 'var(--text-xs)' }}>Entre 10 y 500 caracteres · {motivoAnulacion.trim().length}/500</div>
                            {errorAnulacion && <div style={{ marginTop: 'var(--space-3)', color: 'var(--color-danger)', fontSize: 'var(--text-sm)' }}>{errorAnulacion}</div>}
                        </div>
                        <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-3)' }}>
                            <button className="btn btn-outline" disabled={anulando} onClick={() => setFinalAAnular(null)}>Cancelar</button>
                            <button className="btn btn-primary" style={{ background: 'var(--color-danger)', borderColor: 'var(--color-danger)' }} disabled={anulando || motivoAnulacion.trim().length < 10} onClick={() => void confirmarAnulacionFinal()}>
                                {anulando ? 'Anulando…' : 'Confirmar anulación'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <style jsx>{`
                .modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 2000; backdrop-filter: blur(2px); }
                .modal { background: white; border-radius: var(--radius-lg); display: flex; flex-direction: column; box-shadow: var(--shadow-2xl); }
            `}</style>
        </div>
    )
}
