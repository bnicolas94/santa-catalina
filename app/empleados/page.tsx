'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect, useMemo, useRef, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { Empleado } from '@prisma/client'
import { EmpleadoDialog } from '@/components/empleados/EmpleadoDialog'
import RolesConfigModal from '@/components/empleados/RolesConfigModal'
import { MassLiquidationModal } from '@/components/empleados/MassLiquidationModal'
import { ExpressLiquidationModal } from '@/components/empleados/ExpressLiquidationModal'
import { ConfigLicenciasModal } from '@/components/empleados/ConfigLicenciasModal'
import { ReportePagosModal } from '@/components/empleados/ReportePagosModal'
import FeriadosConfigModal from '@/components/empleados/FeriadosConfigModal'
import { HorasExtrasAdeudadasModal } from '@/components/empleados/HorasExtrasAdeudadasModal'
import { FeriadosAdeudadosModal } from '@/components/empleados/FeriadosAdeudadosModal'
import { CierresMensualesMixtosModal } from '@/components/empleados/CierresMensualesMixtosModal'
import OrganigramaModal from '@/components/empleados/OrganigramaModal'
import TurnosConfigModal from '@/components/empleados/TurnosConfigModal'
import ConceptosSalarialesModal from '@/components/empleados/ConceptosSalarialesModal'
import { VacacionesSACModal } from '@/components/empleados/VacacionesSACModal'
import { ReporteVacacionesModal } from '@/components/empleados/ReporteVacacionesModal'
import { InasistenciasModal } from '@/components/empleados/InasistenciasModal'
import { SancionesModal } from '@/components/empleados/SancionesModal'
import LiquidacionFinalModal from '@/components/empleados/LiquidacionFinalModal'
import { PlanillaUniformesModal } from '@/components/empleados/PlanillaUniformesModal'
import { HistorialSalarialModal } from '@/components/empleados/HistorialSalarialModal'
import {
    parsearFicheroFabrica,
    parsearPlanillaLocal,
    type RegistroFichadaArchivo,
} from '@/lib/fichadas/importar-archivo'
import Link from 'next/link'
import { buscarPersona } from '@/lib/rrhh/buscar-persona'
import ui from './directorio.module.css'
import { normalizarCodigoReloj, origenRelojDesdeFuente } from '@/lib/rrhh/relojes'
import { imprimirCaratulaLegajo, imprimirCaratulasLegajo } from '@/components/empleados/imprimirCaratulaLegajo'
import { nombreEmpleadoApellidoPrimero, ordenarEmpleadosPorApellido } from '@/lib/rrhh/nombres-empleados'
import { empleadoIncluidoEnNomina } from '@/lib/payroll/elegibilidadNomina'
import type { PermissionKey } from '@/lib/access-control'

type EmpleadoConRelojes = Empleado & { codigosReloj?: Array<{ origen: string; codigo: string }> }

export default function EmpleadosPage() {
    return (
        <Suspense fallback={<div>Cargando...</div>}>
            <EmpleadosContent />
        </Suspense>
    )
}

function EmpleadosContent() {
    const { data: session } = useSession()
    const esAdmin = (session?.user as { rol?: string } | undefined)?.rol === 'ADMIN'
    const permisos = (session?.user as { permisos?: Partial<Record<PermissionKey, boolean>> } | undefined)?.permisos
    const puede = (permiso: PermissionKey) => esAdmin || permisos?.[permiso] === true
    const puedeLegajos = puede('permisoPersonalLegajos')
    const puedeAsistencia = puede('permisoPersonalAsistencia')
    const puedeLiquidaciones = puede('permisoPersonalLiquidaciones')
    const puedeSanciones = puede('permisoPersonalSanciones')
    const searchParams = useSearchParams()
    const router = useRouter()
    const openParam = searchParams.get('open')
    const [empleados, setEmpleados] = useState<EmpleadoConRelojes[]>([])
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [dialogOpen, setDialogOpen] = useState(false)
    const [selectedEmpleado, setSelectedEmpleado] = useState<EmpleadoConRelojes | null>(null)
    const [showRolesModal, setShowRolesModal] = useState(false)
    const [showLicenciasModal, setShowLicenciasModal] = useState(false)
    const [showReportePagos, setShowReportePagos] = useState(false)
    const [showHistorialSalarial, setShowHistorialSalarial] = useState(false)
    const [importLoading, setImportLoading] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [reviewModalOpen, setReviewModalOpen] = useState(false)
    const [massLiquidationOpen, setMassLiquidationOpen] = useState(false)
    const [horasAdeudadasOpen, setHorasAdeudadasOpen] = useState(false)
    const [feriadosAdeudadosOpen, setFeriadosAdeudadosOpen] = useState(false)
    const [cierresMensualesOpen, setCierresMensualesOpen] = useState(false)
    const [expressLiquidationOpen, setExpressLiquidationOpen] = useState(false)
    const [showFeriadosModal, setShowFeriadosModal] = useState(false)
    const [pendingRegistros, setPendingRegistros] = useState<RegistroFichadaArchivo[]>([])
    const [pendingImportFormat, setPendingImportFormat] = useState('')
    const [ubicaciones, setUbicaciones] = useState<any[]>([])
    const [updatingId, setUpdatingId] = useState<string | null>(null)
    const [showOrganigramaModal, setShowOrganigramaModal] = useState(false)
    const [showTurnosModal, setShowTurnosModal] = useState(false)
    const [showConceptosModal, setShowConceptosModal] = useState(false)
    const [searchTerm, setSearchTerm] = useState('')
    const [filterActivo, setFilterActivo] = useState<boolean | 'todos'>(true)
    const [vacacionesSacOpen, setVacacionesSacOpen] = useState(false)
    const [showReporteVacaciones, setShowReporteVacaciones] = useState(false)
    const [showInasistenciasModal, setShowInasistenciasModal] = useState(false)
    const [showSancionesModal, setShowSancionesModal] = useState(false)
    const [showLiquidacionFinalModal, setShowLiquidacionFinalModal] = useState(false)
    const [showUniformesModal, setShowUniformesModal] = useState(false)
    const [imprimiendoCaratulaId, setImprimiendoCaratulaId] = useState<string | null>(null)
    const [empleadosCaratulaSeleccionados, setEmpleadosCaratulaSeleccionados] = useState<Set<string>>(new Set())

    const fetchEmpleados = async () => {
        setLoading(true)
        setLoadError('')
        try {
            const res = await fetch('/api/empleados')
            const data = await res.json()
            if (!res.ok) throw new Error(data?.error || 'No se pudo cargar el personal')
            if (!Array.isArray(data)) throw new Error('La respuesta de empleados no es válida')
            setEmpleados(data)
        } catch (error) {
            console.error(error)
            setEmpleados([])
            setLoadError(error instanceof Error ? error.message : 'No se pudo cargar el personal')
        } finally {
            setLoading(false)
        }
    }

    const fetchUbicaciones = async () => {
        try {
            const res = await fetch('/api/ubicaciones')
            const data = await res.json()
            if (!res.ok) throw new Error(data?.error || 'No se pudieron cargar las ubicaciones')
            if (!Array.isArray(data)) throw new Error('La respuesta de ubicaciones no es válida')
            setUbicaciones(data)
        } catch (error) {
            console.error('Error fetching ubicaciones:', error)
            setUbicaciones([])
            setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar las ubicaciones')
        }
    }

    useEffect(() => {
        fetchEmpleados()
        fetchUbicaciones()
    }, [])

    useEffect(() => {
        if (!openParam) return

        // Sincronizar parámetros de URL con estados de modales
        if (openParam === 'weekly') {
            router.replace('/empleados/liquidacion-semanal')
            return
        }
        if (openParam === 'horas-adeudadas' && puedeLiquidaciones) setHorasAdeudadasOpen(true)
        if (openParam === 'feriados-adeudados' && puedeLiquidaciones) setFeriadosAdeudadosOpen(true)
        if (openParam === 'cierres-mensuales' && puedeLiquidaciones) setCierresMensualesOpen(true)
        if (openParam === 'vacaciones' && puedeLiquidaciones) setVacacionesSacOpen(true)
        if (openParam === 'mass' && puedeLiquidaciones) setMassLiquidationOpen(true)
        if (openParam === 'recibos' && puedeLiquidaciones) setShowReportePagos(true)
        if (openParam === 'historial' && puedeLiquidaciones) setShowReporteVacaciones(true)
        if (openParam === 'historial-salarial' && puedeLiquidaciones) setShowHistorialSalarial(true)
        if (openParam === 'roles' && esAdmin) setShowRolesModal(true)
        if (openParam === 'feriados' && puedeLiquidaciones) setShowFeriadosModal(true)
        if (openParam === 'turnos' && puedeAsistencia) setShowTurnosModal(true)
        if (openParam === 'conceptos' && puedeLiquidaciones) setShowConceptosModal(true)
        if (openParam === 'licencias' && puedeAsistencia) setShowLicenciasModal(true)
        if (openParam === 'inasistencias' && puedeAsistencia) setShowInasistenciasModal(true)
        if (openParam === 'sanciones' && puedeSanciones) setShowSancionesModal(true)
        if (openParam === 'liquidacion-final' && puedeLiquidaciones) setShowLiquidacionFinalModal(true)
        if (openParam === 'uniformes' && esAdmin) setShowUniformesModal(true)
        if (openParam === 'new' && puedeLegajos) handleOpenDialog()
    }, [openParam, esAdmin, permisos])

    const closeModal = () => {
        // Limpiar parámetros de URL al cerrar cualquier modal
        const params = new URLSearchParams(searchParams.toString())
        params.delete('open')
        router.push(`/empleados?${params.toString()}`)
        
        // También cerramos los estados locales
        setHorasAdeudadasOpen(false)
        setFeriadosAdeudadosOpen(false)
        setCierresMensualesOpen(false)
        setVacacionesSacOpen(false)
        setMassLiquidationOpen(false)
        setShowReportePagos(false)
        setShowReporteVacaciones(false)
        setShowHistorialSalarial(false)
        setShowRolesModal(false)
        setShowFeriadosModal(false)
        setShowTurnosModal(false)
        setShowConceptosModal(false)
        setShowLicenciasModal(false)
        setDialogOpen(false)
        setExpressLiquidationOpen(false)
        setShowInasistenciasModal(false)
        setShowSancionesModal(false)
        setShowLiquidacionFinalModal(false)
        setShowUniformesModal(false)
    }

    const handleSave = async (formData: any) => {
        const url = selectedEmpleado ? `/api/empleados/${selectedEmpleado.id}` : '/api/empleados'
        const method = selectedEmpleado ? 'PUT' : 'POST'

        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(formData)
        })

        if (!res.ok) {
            const error = await res.json()
            throw new Error(error.error || 'Error al guardar')
        }

        await fetchEmpleados()
        setDialogOpen(false)
    }

    const handleQuickUpdateLocation = async (empleadoId: string, ubicacionId: string) => {
        setUpdatingId(empleadoId)
        try {
            const res = await fetch(`/api/empleados/${empleadoId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ubicacionId: ubicacionId === "" ? null : ubicacionId })
            })

            if (!res.ok) throw new Error('Error al actualizar ubicación')
            
            await fetchEmpleados()
        } catch (error: any) {
            alert(error.message)
        } finally {
            setUpdatingId(null)
        }
    }

    const handleDelete = async (id: string) => {
        if (!confirm('¿Seguro que deseas dar de baja o eliminar este empleado?')) return
        try {
            await fetch(`/api/empleados/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ activo: false })
            })
            await fetchEmpleados()
        } catch (error) {
            console.error(error)
            alert('Error al desactivar empleado')
        }
    }

    const handleImprimirCaratula = async (empleado: EmpleadoConRelojes) => {
        setImprimiendoCaratulaId(empleado.id)
        try {
            await imprimirCaratulaLegajo(empleado)
        } catch (error) {
            console.error(error)
            alert(error instanceof Error ? error.message : 'No se pudo abrir la carátula para imprimir.')
        } finally {
            setImprimiendoCaratulaId(null)
        }
    }

    const handleReactivate = async (id: string) => {
        if (!confirm('¿Deseas reactivar a este empleado?')) return
        try {
            await fetch(`/api/empleados/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ activo: true })
            })
            await fetchEmpleados()
        } catch (error) {
            console.error(error)
            alert('Error al reactivar empleado')
        }
    }

    const handleOpenDialog = (emp?: Empleado) => {
        setSelectedEmpleado(emp || null)
        setDialogOpen(true)
    }

    const handleImportarClic = () => {
        fileInputRef.current?.click()
    }

    const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        setImportLoading(true)
        try {
            const extension = file.name.toLowerCase().split('.').pop()
            let resultado

            if (extension === 'txt') {
                resultado = parsearFicheroFabrica(await file.text())
            } else if (extension === 'xls' || extension === 'xlsx') {
                const XLSX = await import('xlsx')
                const libro = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true })
                const primeraHoja = libro.SheetNames
                    .map(nombre => libro.Sheets[nombre])
                    .find(hoja => Boolean(hoja?.['!ref']))

                if (!primeraHoja) throw new Error('El Excel no contiene hojas con datos.')

                const filas = XLSX.utils.sheet_to_json<unknown[]>(primeraHoja, {
                    header: 1,
                    defval: null,
                    raw: true,
                })
                resultado = parsearPlanillaLocal(
                    filas as Parameters<typeof parsearPlanillaLocal>[0],
                )
            } else {
                throw new Error('Formato no compatible. Usá el TXT de fábrica o el XLS/XLSX del local.')
            }

            if (resultado.registros.length === 0) {
                alert('El archivo es válido, pero todavía no contiene fichadas para importar.')
                return
            }

            setPendingRegistros(resultado.registros)
            setPendingImportFormat(resultado.formato)
            setReviewModalOpen(true)

        } catch (error) {
            console.error(error)
            alert(error instanceof Error ? error.message : 'Falló el procesamiento del archivo.')
        } finally {
            setImportLoading(false)
            if (fileInputRef.current) fileInputRef.current.value = ''
        }
    }

    const handleConfirmImport = async (finalRegistros: RegistroFichadaArchivo[]) => {
        try {
            setImportLoading(true)
            const res = await fetch('/api/fichadas/importar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ registros: finalRegistros }),
                signal: AbortSignal.timeout(60_000),
            })

            const dat = await res.json()
            if (dat.success) {
                const detalleErrores = Array.isArray(dat.errores) && dat.errores.length > 0
                    ? `\n\nObservaciones:\n${dat.errores.join('\n')}`
                    : ''
                alert(`¡Éxito! ${dat.mensaje}${detalleErrores}`)
                setReviewModalOpen(false)
            } else {
                alert('Error en importación: ' + dat.error)
            }
        } catch (error) {
            console.error(error)
            alert('No se pudo completar la importación. Revisá la conexión y volvé a intentar; las marcas ya guardadas no se duplicarán.')
        } finally {
            setImportLoading(false)
        }
    }

    const empleadosOrdenados = useMemo(() => ordenarEmpleadosPorApellido(empleados), [empleados])
    const coincide = buscarPersona(searchTerm)
    const [sede, setSede] = useState('')
    const [rol, setRol] = useState('')
    const [hoy, setHoy] = useState<'' | 'tieneEntrada' | 'esTarde' | 'esAusente'>('')
    const roles = [...new Set(empleados.map(e => e.rol))].sort((a, b) => a.localeCompare(b, 'es'))
    const base = empleadosOrdenados.filter(e =>
        (filterActivo === 'todos' || e.activo === filterActivo)
        && (!sede || (e.ubicacionId || 'ninguna') === sede)
        && (!rol || e.rol === rol)
        && coincide(e.nombre, e.apellido, e.dni, e.codigoBiometrico, ...(e.codigosReloj?.map(r => r.codigo) ?? [])))
    const indicadores = [
        ['', 'Todos'], ['tieneEntrada', 'Con entrada'], ['esTarde', 'Tardanzas'], ['esAusente', 'Sin fichadas'],
    ] as const
    const conMarca = (e: EmpleadoConRelojes, clave: typeof hoy) =>
        !clave || Boolean((e as EmpleadoConRelojes & { asistenciaHoy?: Record<string, boolean> }).asistenciaHoy?.[clave])
    const filteredEmpleados = base.filter(e => !puedeAsistencia || conMarca(e, hoy))
    const limpiar = () => {
        setSearchTerm(''); setRol(''); setSede(''); setFilterActivo(true); setHoy('')
    }
    const todosVisiblesSeleccionados = filteredEmpleados.length > 0 && filteredEmpleados.every(empleado => empleadosCaratulaSeleccionados.has(empleado.id))

    const alternarEmpleadoCaratula = (id: string) => {
        setEmpleadosCaratulaSeleccionados(actual => {
            const siguiente = new Set(actual)
            if (siguiente.has(id)) siguiente.delete(id)
            else siguiente.add(id)
            return siguiente
        })
    }

    const alternarEmpleadosVisibles = () => {
        setEmpleadosCaratulaSeleccionados(actual => {
            const siguiente = new Set(actual)
            if (todosVisiblesSeleccionados) filteredEmpleados.forEach(empleado => siguiente.delete(empleado.id))
            else filteredEmpleados.forEach(empleado => siguiente.add(empleado.id))
            return siguiente
        })
    }

    const imprimirCaratulasSeleccionadas = async () => {
        const seleccionados = empleadosOrdenados.filter(empleado => empleadosCaratulaSeleccionados.has(empleado.id))
        setImprimiendoCaratulaId('varios')
        try {
            await imprimirCaratulasLegajo(seleccionados)
        } catch (error) {
            console.error(error)
            alert(error instanceof Error ? error.message : 'No se pudieron abrir las carátulas para imprimir.')
        } finally {
            setImprimiendoCaratulaId(null)
        }
    }

    return (
        <div className={ui.directory}>
            <div className={ui.heading}>
                <div><small>PERSONAL</small><h1>Directorio de empleados</h1></div>
                <div className={ui.actions}>
                    {puedeAsistencia && openParam !== 'import' && <button className="btn btn-outline btn-sm" onClick={handleImportarClic} disabled={importLoading}>{importLoading ? 'Procesando…' : 'Importar fichadas'}</button>}
                    {puedeLiquidaciones && <>
                        <button className="btn btn-outline btn-sm" onClick={() => setShowReportePagos(true)}>Reporte de pagos</button>
                        <Link className="btn btn-outline btn-sm" href="/empleados/liquidacion-semanal">Liquidación semanal</Link>
                    </>}
                    {puedeLegajos && <button className="btn btn-primary btn-sm" onClick={() => handleOpenDialog()}>+ Nuevo empleado</button>}
                </div>
                {openParam === 'import' && puedeAsistencia && <button type="button" className="btn btn-primary"
                    onClick={handleImportarClic} disabled={importLoading}>
                    {importLoading ? 'Procesando…' : 'Elegir archivo de fichadas'}
                </button>}
                <div style={{ display: 'none' }}>
                    <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileSelected}
                        style={{ display: 'none' }}
                        accept=".txt,.xls,.xlsx"
                    />
                </div>
            </div>

            {loadError && (
                <div className="alert alert-danger" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
                    {loadError}. Cerrá sesión y volvé a ingresar; si continúa, verificá el permiso de Personal.
                </div>
            )}

            <section className={ui.panel} aria-label="Buscar y filtrar empleados">
                <div className={ui.filters}>
                    <label>Buscar empleado<input type="search" placeholder="Nombre, apellido, DNI o reloj" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} /></label>
                    <label>Sede<select value={sede} onChange={e => setSede(e.target.value)}>
                        <option value="">Todas las sedes</option>
                        {ubicaciones.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                        <option value="ninguna">Sin asignar</option>
                    </select></label>
                    <label>Rol<select value={rol} onChange={e => setRol(e.target.value)}>
                        <option value="">Todos los roles</option>
                        {roles.map(r => <option key={r} value={r}>{r}</option>)}
                    </select></label>
                    <label>Estado<select value={String(filterActivo)} onChange={e => setFilterActivo(e.target.value === 'todos' ? 'todos' : e.target.value === 'true')}>
                        <option value="true">Activos</option><option value="false">Inactivos</option><option value="todos">Todos</option>
                    </select></label>
                    <button className="btn btn-ghost btn-sm" onClick={limpiar}>Limpiar filtros</button>
                </div>
                {puedeAsistencia && !loading && <div className={ui.chips}>
                    <strong>Hoy</strong>
                    {indicadores.map(([clave, titulo]) => <button key={clave} aria-pressed={hoy === clave} onClick={() => setHoy(hoy === clave ? '' : clave)}>
                        {titulo} <b>{base.filter(e => conMarca(e, clave)).length}</b>
                    </button>)}
                </div>}
            </section>
            <div className={ui.heading}>
                <strong role="status">{loading ? 'Buscando…' : filteredEmpleados.length + ' de ' + empleados.length + ' empleados'}</strong>
                <div className={ui.actions}>
                    {puedeLegajos && empleadosCaratulaSeleccionados.size > 0 && <>
                        <button type="button" className="btn btn-primary btn-sm" disabled={imprimiendoCaratulaId === 'varios'} onClick={() => void imprimirCaratulasSeleccionadas()}>
                            {imprimiendoCaratulaId === 'varios' ? 'Preparando…' : `🖨 Imprimir carátulas (${empleadosCaratulaSeleccionados.size})`}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEmpleadosCaratulaSeleccionados(new Set())}>Limpiar selección</button>
                    </>}
                </div>
            </div>
            
            {loading ? (
                <div className="empty-state">
                    <div className="spinner"></div>
                    <p>Cargando empleados...</p>
                </div>
            ) : (
                <div className={ui.results}>
                    <table className="table">
                        <thead>
                            <tr>
                                <th>{puedeLegajos ? <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: filteredEmpleados.length ? 'pointer' : 'default' }}><input type="checkbox" aria-label="Seleccionar empleados visibles" disabled={filteredEmpleados.length === 0} checked={todosVisiblesSeleccionados} onChange={alternarEmpleadosVisibles} /> Empleado</label> : 'Empleado'}</th>
                                <th>Rol / Puesto</th>
                                <th>Contacto</th>
                                {puedeLiquidaciones && <th>Sueldo / Ciclo</th>}
                                <th>Ubicación</th>
                                {puedeAsistencia && <th>Hoy</th>}
                                <th>Estado</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredEmpleados.map((emp: any) => (
                                <tr key={emp.id} style={{ opacity: emp.activo ? 1 : 0.6 }}>
                                    <td>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                            {puedeLegajos && <input type="checkbox" aria-label={`Seleccionar carátula de ${nombreEmpleadoApellidoPrimero(emp)}`} checked={empleadosCaratulaSeleccionados.has(emp.id)} onChange={() => alternarEmpleadoCaratula(emp.id)} />}
                                            <div style={{
                                                width: 40, height: 40, borderRadius: '50%',
                                                backgroundColor: 'var(--color-info-bg)', color: 'var(--color-info)',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold'
                                            }}>
                                                {emp.nombre.charAt(0)}{(emp as any).apellido?.charAt(0) || ''}
                                            </div>
                                            <div>
                                                <Link href={`/empleados/${emp.id}`} style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                                                    {nombreEmpleadoApellidoPrimero(emp)}
                                                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                                                </Link>
                                                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-gray-500)', marginTop: '2px' }}>
                                                    DNI: {emp.dni || 'S/D'} · Reloj: {emp.codigoBiometrico || '—'}
                                                </div>
                                                <div className={ui.links}>
                                                    {puedeAsistencia && <Link prefetch={false} href={'/empleados/' + emp.id + '?tab=fichadas'}>Fichadas y extras</Link>}
                                                    {puedeLiquidaciones && <Link prefetch={false} href={'/empleados/' + emp.id + '?tab=liquidaciones'}>Recibos</Link>}
                                                    {puede('permisoPersonalPrestamos') && <Link prefetch={false} href={'/empleados/' + emp.id + '?tab=prestamos'}>Préstamos</Link>}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td data-label="Rol y puesto">
                                        <span className="badge badge-info">
                                            {emp.rol}
                                        </span>
                                        {(emp as any).area && (
                                            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-gray-500)', marginTop: '2px' }}>
                                                <span style={{
                                                    display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                                                    backgroundColor: (emp as any).area?.color || 'var(--color-gray-300)',
                                                    marginRight: 4
                                                }} />
                                                {(emp as any).area?.nombre}
                                                {(emp as any).puesto && <span> • {(emp as any).puesto?.nombre}</span>}
                                            </div>
                                        )}
                                    </td>
                                    <td data-label="Contacto">
                                        <div>{emp.email}</div>
                                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-gray-500)' }}>{emp.telefono || '—'}</div>
                                    </td>
                                    {puedeLiquidaciones && <td data-label="Sueldo y ciclo">
                                        <div style={{ fontWeight: 600 }}>{(emp as any).cicloPago || 'SEMANAL'}</div>
                                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-gray-500)' }}>
                                            ${(emp as any).sueldoBaseMensual?.toLocaleString() || '0'}
                                        </div>
                                        {(emp as any).modalidadPago === 'MENSUAL_MIXTA' && (
                                            <span className="badge" style={{ marginTop: 4, color: '#175cd3', background: '#eff8ff', fontSize: 10 }}>
                                                Mensual mixta
                                            </span>
                                        )}
                                    </td>}
                                    <td data-label="Sede">
                                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                            {puedeLegajos ? <select
                                                value={emp.ubicacionId || ''}
                                                onChange={(e) => handleQuickUpdateLocation(emp.id, e.target.value)}
                                                disabled={updatingId === emp.id}
                                                style={{
                                                    appearance: 'none',
                                                    padding: '4px 28px 4px 8px',
                                                    fontSize: 'var(--text-xs)',
                                                    fontWeight: 500,
                                                    borderRadius: 'var(--radius-md)',
                                                    border: '1px solid var(--color-gray-200)',
                                                    backgroundColor: emp.ubicacionId ? 'var(--color-gray-50)' : 'transparent',
                                                    color: emp.ubicacionId ? 'var(--color-gray-800)' : 'var(--color-gray-400)',
                                                    cursor: updatingId === emp.id ? 'wait' : 'pointer',
                                                    width: 'auto',
                                                    minWidth: '120px'
                                                }}
                                            >
                                                <option value="">— Sin asignar —</option>
                                                {ubicaciones.map(u => (
                                                    <option key={u.id} value={u.id}>
                                                        {u.tipo === 'FABRICA' ? '🏭' : '🏪'} {u.nombre}
                                                    </option>
                                                ))}
                                            </select> : <span>{ubicaciones.find(u => u.id === emp.ubicacionId)?.nombre || 'Sin asignar'}</span>}
                                            <div style={{
                                                position: 'absolute',
                                                right: '8px',
                                                pointerEvents: 'none',
                                                color: 'var(--color-gray-400)',
                                                display: 'flex'
                                            }}>
                                                {puedeLegajos && (updatingId === emp.id ? (
                                                    <div className="spinner-xs"></div>
                                                ) : (
                                                    <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
                                                ))}
                                            </div>
                                        </div>
                                    </td>
                                    {puedeAsistencia && <td data-label="Hoy">
                                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                            <div 
                                                title={ (emp as any).asistenciaHoy?.tieneEntrada ? 'Entrada registrada' : 'Sin entrada' }
                                                style={{ 
                                                    width: 10, height: 10, borderRadius: '50%', 
                                                    backgroundColor: (emp as any).asistenciaHoy?.esTarde ? 'var(--color-danger)' : ((emp as any).asistenciaHoy?.tieneEntrada ? 'var(--color-success)' : 'var(--color-gray-200)') 
                                                }} 
                                            />
                                            <div 
                                                title={ (emp as any).asistenciaHoy?.tieneSalida ? 'Salida registrada' : 'Sin salida' }
                                                style={{ 
                                                    width: 10, height: 10, borderRadius: '50%', 
                                                    backgroundColor: (emp as any).asistenciaHoy?.tieneSalida ? 'var(--color-success)' : 'var(--color-gray-200)' 
                                                }} 
                                            />
                                            { (emp as any).asistenciaHoy?.esTarde && (
                                                <span style={{ fontSize: '9px', color: 'var(--color-danger)', fontWeight: 800 }}>TARDE</span>
                                            )}
                                        </div>
                                    </td>}
                                    <td data-label="Estado">
                                        {!emp.activo ? <span className="badge badge-neutral">Inactivo</span>
                                            : emp.incluidoNomina === false
                                                ? <span className="badge badge-warning">Fuera de nómina</span>
                                                : <span className="badge badge-success">Activo</span>}
                                    </td>
                                    <td data-label="Acciones">
                                        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                                            {puedeLegajos && <button
                                                className="btn btn-ghost btn-icon"
                                                onClick={() => void handleImprimirCaratula(emp)}
                                                disabled={imprimiendoCaratulaId === emp.id}
                                                title="Imprimir carátula A4"
                                            >
                                                <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2m-12-5h12v9H6v-9z" /></svg>
                                            </button>}
                                            {puedeLegajos && <button
                                                className="btn btn-ghost btn-icon"
                                                onClick={() => handleOpenDialog(emp)}
                                                title="Editar"
                                            >
                                                <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                                            </button>}
                                            {puedeLiquidaciones && <button
                                                className="btn btn-ghost btn-icon"
                                                onClick={() => { setSelectedEmpleado(emp); setExpressLiquidationOpen(true); }}
                                                disabled={!empleadoIncluidoEnNomina(emp)}
                                                title={empleadoIncluidoEnNomina(emp) ? 'Liquidación Express' : 'Esta persona está fuera de nómina'}
                                                style={{ color: 'var(--color-success)' }}
                                            >
                                                <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                            </button>}
                                            {puedeLegajos && (emp.activo ? (
                                                <button
                                                    className="btn btn-ghost btn-icon"
                                                    style={{ color: 'var(--color-danger)' }}
                                                    onClick={() => handleDelete(emp.id)}
                                                    title="Dar de baja"
                                                >
                                                    <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                                </button>
                                            ) : (
                                                <button
                                                    className="btn btn-ghost btn-icon"
                                                    style={{ color: 'var(--color-info)' }}
                                                    onClick={() => handleReactivate(emp.id)}
                                                    title="Reactivar empleado"
                                                >
                                                    <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                                                </button>
                                            ))}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {filteredEmpleados.length === 0 && !loadError && (
                                <tr>
                                    <td colSpan={6 + Number(puedeLiquidaciones) + Number(puedeAsistencia)} className={ui.empty}>
                                        No hay empleados con estos filtros. <button className="btn btn-outline btn-sm" onClick={limpiar}>Limpiar filtros</button>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {reviewModalOpen && (
                <ReviewImportModal
                    registros={pendingRegistros}
                    empleados={empleadosOrdenados}
                    formato={pendingImportFormat}
                    confirmando={importLoading}
                    onClose={() => setReviewModalOpen(false)}
                    onConfirm={handleConfirmImport}
                />
            )}

            {massLiquidationOpen && (
                <MassLiquidationModal
                    empleados={empleadosOrdenados}
                    onClose={closeModal}
                    onSuccess={() => { fetchEmpleados(); closeModal(); }}
                />
            )}

            {expressLiquidationOpen && selectedEmpleado && (
                <ExpressLiquidationModal
                    empleado={selectedEmpleado}
                    onClose={() => setExpressLiquidationOpen(false)}
                    onSuccess={() => fetchEmpleados()}
                />
            )}

            {dialogOpen && (
                <EmpleadoDialog
                    empleado={selectedEmpleado}
                    esAdmin={esAdmin}
                    onClose={closeModal}
                    onSave={handleSave}
                />
            )}

            {showRolesModal && (
                <RolesConfigModal
                    onClose={closeModal}
                    onRolesChanged={() => {
                        // Refresh logic if needed
                    }}
                />
            )}
            {showLicenciasModal && (
                <ConfigLicenciasModal onClose={closeModal} />
            )}
            {showReporteVacaciones && (
                <ReporteVacacionesModal onClose={closeModal} />
            )}
            {showHistorialSalarial && (
                <HistorialSalarialModal empleados={empleadosOrdenados} onClose={closeModal} />
            )}
            
            {showReportePagos && (
                <ReportePagosModal onClose={closeModal} />
            )}
            {showFeriadosModal && (
                <FeriadosConfigModal onClose={closeModal} />
            )}
            {horasAdeudadasOpen && (
                <HorasExtrasAdeudadasModal empleados={empleadosOrdenados} onClose={closeModal} />
            )}
            {feriadosAdeudadosOpen && (
                <FeriadosAdeudadosModal onClose={closeModal} />
            )}
            {cierresMensualesOpen && (
                <CierresMensualesMixtosModal onClose={closeModal} />
            )}
            {showOrganigramaModal && (
                <OrganigramaModal
                    onClose={closeModal}
                    empleados={empleadosOrdenados.map(e => ({ id: e.id, nombre: e.nombre, apellido: (e as any).apellido }))}
                    onChanged={() => fetchEmpleados()}
                />
            )}
            {showTurnosModal && (
                <TurnosConfigModal onClose={closeModal} empleados={empleadosOrdenados} />
            )}
            {showConceptosModal && (
                <ConceptosSalarialesModal onClose={closeModal} />
            )}
            {vacacionesSacOpen && (
                <VacacionesSACModal 
                    empleados={empleadosOrdenados.filter(e => e.activo)}
                    onClose={closeModal} 
                />
            )}
            {showInasistenciasModal && (
                <InasistenciasModal
                    isOpen={showInasistenciasModal}
                    onClose={closeModal}
                    empleados={empleadosOrdenados}
                />
            )}
            {showSancionesModal && (
                <SancionesModal
                    isOpen={showSancionesModal}
                    onClose={closeModal}
                    empleados={empleadosOrdenados}
                />
            )}
            {showLiquidacionFinalModal && (
                <LiquidacionFinalModal
                    empleados={empleadosOrdenados}
                    selectedEmpleadoId={selectedEmpleado?.id}
                    onClose={closeModal}
                    onSuccess={() => fetchEmpleados()}
                />
            )}
            {showUniformesModal && esAdmin && (
                <PlanillaUniformesModal onClose={closeModal} />
            )}
        </div>
    )
}

function ReviewImportModal({ registros, empleados, formato, confirmando, onClose, onConfirm }: {
    registros: RegistroFichadaArchivo[]
    empleados: EmpleadoConRelojes[]
    formato: string
    confirmando: boolean
    onClose: () => void
    onConfirm: (data: RegistroFichadaArchivo[]) => void
}) {
    const [localRegistros, setLocalRegistros] = useState(registros)
    const manualIdRef = useRef(0)

    const handleUpdateFichada = (idTemp: string, newTime: string) => {
        setLocalRegistros(prev => prev.map(r => {
            if (r.idTemp === idTemp) {
                // Mantenemos la fecha original pero cambiamos la hora
                const d = new Date(r.fechaHora)
                const [h, m] = newTime.split(':')
                d.setHours(parseInt(h), parseInt(m))
                return { ...r, fechaHora: d.toISOString() }
            }
            return r
        }))
    }

    const handleAddMissing = (baseRegistro: RegistroFichadaArchivo, type: 'entrada' | 'salida') => {
        manualIdRef.current += 1
        const newReg: RegistroFichadaArchivo = {
            idTemp: `manual-${baseRegistro.idTemp}-${type}-${manualIdRef.current}`,
            codigoBiometrico: baseRegistro.codigoBiometrico,
            fechaHora: baseRegistro.fechaHora, // Por defecto misma hora para que el usuario la ajuste
            tipo: type,
            originalStr: 'Manual',
            nombreOrigen: baseRegistro.nombreOrigen,
            fuente: baseRegistro.fuente,
        }
        setLocalRegistros(prev => [...prev, newReg].sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime()))
    }

    const handleDelete = (idTemp: string) => {
        setLocalRegistros(prev => prev.filter(r => r.idTemp !== idTemp))
    }

    // Agrupar por empleado y día para visualizar inconsistencias
    const agrupados: Record<string, RegistroFichadaArchivo[]> = {}
    localRegistros.forEach(r => {
        const codigoNormalizado = normalizarCodigoReloj(r.codigoBiometrico)
        const origen = origenRelojDesdeFuente(r.fuente)
        const empEspecifico = empleados.find(e => e.codigosReloj?.some(vinculo => vinculo.origen === origen && vinculo.codigo === codigoNormalizado))
        const emp = empEspecifico || (origen !== 'VILLA_ELISA'
            ? empleados.find(e => normalizarCodigoReloj(e.codigoBiometrico) === codigoNormalizado)
            : undefined)
        const nombre = emp ? nombreEmpleadoApellidoPrimero(emp) : `Código ${r.codigoBiometrico} (No vinculado)`
        const fecha = new Date(r.fechaHora).toLocaleDateString()
        const nombreArchivo = r.nombreOrigen && r.nombreOrigen.toLocaleLowerCase() !== nombre.trim().toLocaleLowerCase()
            ? ` · En archivo: ${r.nombreOrigen}`
            : ''
        const key = `${nombre}${nombreArchivo} - ${fecha}`
        if (!agrupados[key]) agrupados[key] = []
        agrupados[key].push(r)
    })
    const cantidadConflictos = Object.values(agrupados).filter(marcas => {
        const ordenadas = [...marcas].sort((a, b) => a.fechaHora.localeCompare(b.fechaHora))
        return ordenadas.length % 2 !== 0 || ordenadas.some((marca, indice) =>
            marca.tipo !== (indice % 2 === 0 ? 'entrada' : 'salida'))
    }).length
    const idsVillaElisaSinVincular = [...new Set(localRegistros
        .filter(registro => registro.fuente === 'villa_elisa_xls' && !empleados.some(empleado => empleado.codigosReloj?.some(vinculo =>
            vinculo.origen === 'VILLA_ELISA' && vinculo.codigo === normalizarCodigoReloj(registro.codigoBiometrico),
        )))
        .map(registro => registro.codigoBiometrico))]

    return (
        <div className="modal-overlay" onClick={confirmando ? undefined : onClose}>
            <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '900px', width: '95%', maxHeight: '90vh', overflow: 'hidden' }}>
                <div className="modal-header">
                    <div>
                        <h2>🛡️ Asistente de Validación</h2>
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-gray-500)' }}>Revisa y corrige las fichadas antes de guardarlas.</p>
                    </div>
                    <button onClick={onClose} className="btn btn-ghost btn-icon" disabled={confirmando}>✕</button>
                </div>
                <div className="modal-body" style={{ overflowY: 'auto' }}>
                    <div style={{
                        marginBottom: 'var(--space-4)',
                        padding: 'var(--space-3)',
                        borderRadius: 'var(--radius-md)',
                        background: cantidadConflictos > 0 ? '#fff7ed' : 'var(--color-gray-50)',
                        border: `1px solid ${cantidadConflictos > 0 ? '#fdba74' : 'var(--color-gray-200)'}`,
                    }}>
                        <strong>{formato}</strong> · {localRegistros.length} marcas detectadas
                        {cantidadConflictos > 0 && (
                            <div style={{ marginTop: '6px', color: '#9a3412', fontSize: 'var(--text-xs)' }}>
                                {cantidadConflictos} jornada(s) necesitan revisión porque falta o está desordenada alguna marca.
                            </div>
                        )}
                        {idsVillaElisaSinVincular.length > 0 && (
                            <div style={{ marginTop: '6px', color: '#991b1b', fontSize: 'var(--text-xs)' }}>
                                Falta vincular los IDs de Villa Elisa: {idsVillaElisaSinVincular.join(', ')}. No se puede importar hasta definir a qué empleado corresponde cada uno.
                            </div>
                        )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                        {Object.entries(agrupados).map(([key, marcas]) => {
                            const marcasOrdenadas = [...marcas].sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())
                            const isOdd = marcasOrdenadas.length % 2 !== 0
                            const hasConflict = isOdd || marcasOrdenadas.some((m, idx) => {
                                // Verificar secuencia entrada -> salida
                                if (idx % 2 === 0 && m.tipo !== 'entrada') return true
                                if (idx % 2 !== 0 && m.tipo !== 'salida') return true
                                return false
                            })

                            return (
                                <div key={key} className="card" style={{ borderLeft: hasConflict ? '4px solid var(--color-danger)' : '4px solid var(--color-success)' }}>
                                    <div className="card-body" style={{ padding: 'var(--space-3)' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 'var(--space-2)' }}>
                                            <span style={{ fontWeight: 700 }}>{key}</span>
                                            {isOdd && <span className="badge badge-danger">Falta una marca</span>}
                                        </div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                                            {marcasOrdenadas.map((m) => (
                                                <div key={m.idTemp} style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '8px',
                                                    backgroundColor: 'var(--color-gray-50)',
                                                    padding: '4px 8px',
                                                    borderRadius: 'var(--radius-md)',
                                                    border: '1px solid var(--color-gray-200)'
                                                }}>
                                                    <span className={`badge ${m.tipo === 'entrada' ? 'badge-success' : 'badge-warning'}`} style={{ fontSize: '10px' }}>
                                                        {m.tipo.toUpperCase()}
                                                    </span>
                                                    <input
                                                        type="time"
                                                        value={new Date(m.fechaHora).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                                                        onChange={(e) => handleUpdateFichada(m.idTemp, e.target.value)}
                                                        style={{ border: 'none', background: 'transparent', fontWeight: 600, width: '70px' }}
                                                    />
                                                    <button onClick={() => handleDelete(m.idTemp)} style={{ background: 'none', border: 'none', cursor: 'pointer', opacity: 0.5 }}>✕</button>
                                                </div>
                                            ))}
                                            <div style={{ display: 'flex', gap: '4px' }}>
                                                <button className="btn btn-ghost btn-sm" onClick={() => handleAddMissing(marcas[0], 'entrada')}>+ Ent.</button>
                                                <button className="btn btn-ghost btn-sm" onClick={() => handleAddMissing(marcas[0], 'salida')}>+ Sal.</button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
                <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-3)' }}>
                    <button className="btn btn-outline" onClick={onClose} disabled={confirmando}>Cancelar</button>
                    <button
                        className="btn btn-primary"
                        onClick={() => onConfirm(localRegistros)}
                        disabled={confirmando || idsVillaElisaSinVincular.length > 0}
                    >
                        {confirmando ? 'Importando fichadas…' : `Confirmar e Importar (${localRegistros.length})`}
                    </button>
                </div>
            </div>
            <style jsx>{`
                .modal-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(0, 0, 0, 0.5);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 1000;
                    backdrop-filter: blur(2px);
                }
                .modal {
                    background: white;
                    border-radius: var(--radius-lg);
                    display: flex;
                    flex-direction: column;
                }
            `}</style>
        </div>
    )
}
