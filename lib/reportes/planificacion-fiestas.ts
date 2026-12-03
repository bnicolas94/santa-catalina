import { calcularProyeccion, familiasPermitidas, type EscenarioCapacidad, type FamiliaSimulacion, type FuentesProyeccion, type UnidadSimulacion } from './proyeccion-capacidad'

export type UnidadFiestas = 'gutierrez_estandar' | 'gutierrez_personalizados' | 'villa_elisa'
export type SucursalFiestas = 'gutierrez' | 'villa_elisa'
export type DiaFiestas = {
    fecha: string; produccion: boolean; retiro: boolean; inicioProduccion: string; finProduccion: string
    inicioRetiro: string; finRetiro: string; pausas: Array<{ desde: string; hasta: string }>
    jornadas: Record<UnidadFiestas, { empleados: number; horasNormales: number; horasExtras: number; factorRendimiento: number }>
}
export type DemandaFiestas = { id: string; origen: 'reserva' | 'propuesta'; fechaRetiro: string; horaRetiro?: string; sucursal: SucursalFiestas; familia: FamiliaSimulacion; presentacion: number; paquetes: number; componentes?: Array<{ familia: FamiliaSimulacion; sandwiches: number }> }
export type ConfiguracionFiestas = { anio: number; dias: DiaFiestas[]; demanda: DemandaFiestas[]; vidaUtilHoras: Record<FamiliaSimulacion, number>; minutosPreparacion: Record<FamiliaSimulacion, number>; capacidadRefrigeracion: Record<SucursalFiestas, number | null>; horariosValidados: boolean; preparacionValidada: boolean; refrigeracionValidada: boolean; reservasActualizadas: boolean }
export type CapacidadFranja = { id: string; unidad: UnidadFiestas; fecha: string; desde: string; hasta: string; capacidadMili: number; restanteMili: number }
export type AsignacionFiestas = { demandaId: string; franjaId: string; fechaProduccion: string; finProduccion: string; unidad: UnidadFiestas; planchas: number; esfuerzo: number; antiguedadHoras: number }
export type IncidenciaFiestas = { codigo: string; detalle: string; demandaId?: string; gravedad: 'informativa' | 'pendiente' | 'critica' }
export type ResultadoFiestas = { estado: 'factible' | 'restricciones_incumplidas' | 'solucion_no_encontrada' | 'datos_insuficientes' | 'inviabilidad_confirmada'; capacidades: CapacidadFranja[]; asignaciones: AsignacionFiestas[]; incidencias: IncidenciaFiestas[]; refrigeracion: Array<{ fabrica: SucursalFiestas; picoPlanchas: number; capacidad: number | null; exceso: number | null }>; stock: Array<{ fecha: string; sucursal: SucursalFiestas; familia: FamiliaSimulacion; presentacion: number; paquetes: number; planchas: number; sandwiches: number; esfuerzo: number }>; totalPlanchas: number; totalEsfuerzo: number; planchasReservadas: number; planchasAsignadas: number; esfuerzoAsignado: number; aprobable: boolean }

const unidades: UnidadFiestas[] = ['gutierrez_estandar', 'gutierrez_personalizados', 'villa_elisa']
const familias: FamiliaSimulacion[] = ['48 Jamón y Queso', '24 Jamón y Queso', '48 Clásicos', '48 Especiales', 'Elegidos comunes', 'Personalizados', 'Premium']
const fechaMinutos = (fecha: string, hora: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new Error('Fecha u hora inválida.')
    const ms = Date.parse(`${fecha}T${hora}:00Z`)
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== fecha) throw new Error('Fecha inválida.')
    return ms / 60000
}
const horaMinutos = (hora: string) => fechaMinutos('2026-01-01', hora) - fechaMinutos('2026-01-01', '00:00')
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const claves = (obj: Record<string, unknown>) => Object.keys(obj)

export function calendarioInicialFiestas(anio: number): DiaFiestas[] {
    if (!Number.isInteger(anio) || anio < 2026 || anio > 2100) throw new Error('Año fuera de rango.')
    return Array.from({ length: 12 }, (_, i) => {
        const dia = i + 20, fecha = `${anio}-12-${String(dia).padStart(2, '0')}`
        const diaSemana = new Date(`${fecha}T12:00:00Z`).getUTCDay()
        const produccion = ![24, 25, 31].includes(dia)
        const retiro = ![20, 25].includes(dia)
        const finRetiro = [24, 31].includes(dia) || diaSemana === 0 ? '13:00' : diaSemana === 1 ? '18:00' : '20:00'
        return { fecha, produccion, retiro, inicioProduccion: '08:00', finProduccion: '20:00', inicioRetiro: '09:00', finRetiro, pausas: [],
            jornadas: { gutierrez_estandar: { empleados: 7, horasNormales: produccion ? 8 : 0, horasExtras: produccion ? 4 : 0, factorRendimiento: 1 },
                gutierrez_personalizados: { empleados: 3, horasNormales: produccion ? 8 : 0, horasExtras: produccion ? 4 : 0, factorRendimiento: 1 },
                villa_elisa: { empleados: 5, horasNormales: produccion ? 8 : 0, horasExtras: produccion ? 4 : 0, factorRendimiento: 1 } } }
    })
}

export function configuracionInicialFiestas(anio = 2026): ConfiguracionFiestas {
    return { anio, dias: calendarioInicialFiestas(anio), demanda: [], vidaUtilHoras: Object.fromEntries(familias.map(f => [f, 72])) as ConfiguracionFiestas['vidaUtilHoras'],
        minutosPreparacion: Object.fromEntries(familias.map(f => [f, 0])) as ConfiguracionFiestas['minutosPreparacion'], capacidadRefrigeracion: { gutierrez: null, villa_elisa: null }, horariosValidados: false, preparacionValidada: false, refrigeracionValidada: false, reservasActualizadas: false }
}

export function planchasDePaquetes(paquetes: number, presentacion: number) {
    if (!Number.isInteger(paquetes) || paquetes < 0 || paquetes > 100000 || !Number.isInteger(presentacion) || presentacion < 8 || presentacion % 8 !== 0 || presentacion > 1000) throw new Error('Cantidad o presentación inválida.')
    return paquetes * presentacion / 8
}

export function unidadParaDemanda(d: Pick<DemandaFiestas, 'sucursal' | 'familia'>): UnidadFiestas {
    return d.sucursal === 'villa_elisa' ? 'villa_elisa' : familiasPermitidas.gutierrez_estandar.includes(d.familia) ? 'gutierrez_estandar' : 'gutierrez_personalizados'
}

function costoEsfuerzoMili(d: DemandaFiestas, escenario: EscenarioCapacidad) {
    const factores = escenario.unidades[unidadParaDemanda(d)].factores
    const componentes = d.componentes?.length ? d.componentes : [{ familia: d.familia, sandwiches: d.presentacion * d.paquetes }]
    const sandwiches = suma(componentes.map(x => x.sandwiches))
    return Math.ceil((sandwiches ? suma(componentes.map(x => x.sandwiches * factores[x.familia].valor)) / sandwiches : factores[d.familia].valor) * 1000)
}

export function validarConfiguracionFiestas(c: ConfiguracionFiestas, e: EscenarioCapacidad) {
    if (e.modoGutierrez !== 'separado') throw new Error('CAP-004 requiere un escenario CAP-003 con los dos equipos de Gutiérrez separados y productividad manual validada.')
    if (!Array.isArray(c.dias) || c.dias.length < 1 || c.dias.length > 60) throw new Error('Calendario fuera de rango.')
    if (c.dias.filter(d => d.produccion).length > 28) throw new Error('CAP-003 admite hasta 28 jornadas productivas por escenario.')
    const fechas = new Set<string>()
    for (const d of c.dias) {
        fechaMinutos(d.fecha, d.inicioProduccion); fechaMinutos(d.fecha, d.finProduccion); fechaMinutos(d.fecha, d.inicioRetiro); fechaMinutos(d.fecha, d.finRetiro)
        if (!d.fecha.startsWith(`${c.anio}-`) || fechas.has(d.fecha)) throw new Error('Fechas duplicadas o fuera de campaña.')
        fechas.add(d.fecha)
        if (c.anio === 2026 && ['2026-12-24', '2026-12-25', '2026-12-31'].includes(d.fecha) && d.produccion) throw new Error(`No se produce el ${d.fecha}.`)
        if (horaMinutos(d.finProduccion) <= horaMinutos(d.inicioProduccion) || horaMinutos(d.finRetiro) <= horaMinutos(d.inicioRetiro)) throw new Error(`Horarios inválidos el ${d.fecha}.`)
        for (const p of d.pausas) if (horaMinutos(p.desde) < horaMinutos(d.inicioProduccion) || horaMinutos(p.hasta) > horaMinutos(d.finProduccion) || horaMinutos(p.hasta) <= horaMinutos(p.desde)) throw new Error(`Pausa inválida el ${d.fecha}.`)
        const libres = Array.from({ length: horaMinutos(d.finProduccion) - horaMinutos(d.inicioProduccion) }, (_, i) => horaMinutos(d.inicioProduccion) + i).filter(minuto => !d.pausas.some(p => minuto >= horaMinutos(p.desde) && minuto < horaMinutos(p.hasta))).length / 60
        for (const u of unidades) { const j = d.jornadas[u]; if (!j || !Number.isInteger(j.empleados) || j.empleados < 0 || j.empleados > 200 || !Number.isFinite(j.horasNormales) || !Number.isFinite(j.horasExtras) || j.horasNormales < 0 || j.horasExtras < 0 || j.horasNormales + j.horasExtras > 16 || j.factorRendimiento < 0 || j.factorRendimiento > 2 || (d.produccion && j.empleados > 0 && j.horasNormales + j.horasExtras > libres)) throw new Error(`Jornada inválida de ${u} el ${d.fecha}: revisá horas y pausas.`) }
    }
    if (!Array.isArray(c.demanda) || c.demanda.length > 2000) throw new Error('Demanda fuera de rango.')
    const ids = new Set<string>()
    for (const x of c.demanda) {
        if (!x.id || ids.has(x.id)) throw new Error('ID de demanda vacío o duplicado.')
        ids.add(x.id)
        if (!['reserva', 'propuesta'].includes(x.origen) || !['gutierrez', 'villa_elisa'].includes(x.sucursal) || !familias.includes(x.familia) || !fechas.has(x.fechaRetiro)) throw new Error(`Demanda inválida: ${x.id}.`)
        if (x.horaRetiro) fechaMinutos(x.fechaRetiro, x.horaRetiro)
        planchasDePaquetes(x.paquetes, x.presentacion)
        if (x.componentes) { const total = suma(x.componentes.map(k => k.sandwiches)); if (!['Elegidos comunes', 'Personalizados', 'Premium'].includes(x.familia) || total !== x.paquetes * x.presentacion || x.componentes.some(k => !familiasPermitidas[unidadParaDemanda(x)].includes(k.familia) || !Number.isInteger(k.sandwiches) || k.sandwiches < 1)) throw new Error(`Componentes inválidos: ${x.id}.`) }
    }
    if (suma(c.demanda.map(x => planchasDePaquetes(x.paquetes, x.presentacion))) > 20000) throw new Error('La simulación admite hasta 20.000 planchas por cálculo; dividí el escenario.')
    for (const f of familias) if (!Number.isFinite(c.vidaUtilHoras[f]) || c.vidaUtilHoras[f] <= 0 || c.vidaUtilHoras[f] > 72 || !Number.isInteger(c.minutosPreparacion[f]) || c.minutosPreparacion[f] < 0 || c.minutosPreparacion[f] > 1440) throw new Error(`Vida útil o preparación inválida: ${f}.`)
    for (const fabrica of ['gutierrez', 'villa_elisa'] as const) { const capacidad = c.capacidadRefrigeracion?.[fabrica]; if (capacidad !== null && (!Number.isFinite(capacidad) || !Number.isInteger(capacidad) || capacidad < 0 || capacidad > 100000)) throw new Error(`Capacidad de refrigeración inválida en ${fabrica}.`) }
}

type NodoDemanda = { id: string; costo: number; retiro: number; elegibles: number[]; cantidad: number; datos: DemandaFiestas }
type Ocupacion = { nodo: number; costo: number }

function flujoMaximo(nodos: NodoDemanda[], franjas: CapacidadFranja[]) {
    const n = nodos.length, m = franjas.length, total = n + m + 2, fuente = total - 2, sumidero = total - 1
    const grafo: Array<Array<{ destino: number; inversa: number; capacidad: number }>> = Array.from({ length: total }, () => [])
    const agregar = (a: number, b: number, capacidad: number) => { const x = { destino: b, inversa: grafo[b].length, capacidad }, y = { destino: a, inversa: grafo[a].length, capacidad: 0 }; grafo[a].push(x); grafo[b].push(y) }
    nodos.forEach((x, i) => { agregar(fuente, i, x.cantidad * x.costo); x.elegibles.forEach(j => agregar(i, n + j, x.cantidad * x.costo)) })
    franjas.forEach((x, j) => agregar(n + j, sumidero, x.capacidadMili))
    let flujo = 0
    for (;;) {
        const nivel = Array(total).fill(-1), cola = [fuente]; nivel[fuente] = 0
        for (let q = 0; q < cola.length; q++) for (const a of grafo[cola[q]]) if (a.capacidad > 0 && nivel[a.destino] < 0) { nivel[a.destino] = nivel[cola[q]] + 1; cola.push(a.destino) }
        if (nivel[sumidero] < 0) return flujo
        const siguiente = Array(total).fill(0)
        const dfs = (v: number, disponible: number): number => { if (v === sumidero) return disponible; for (; siguiente[v] < grafo[v].length; siguiente[v]++) { const a = grafo[v][siguiente[v]]; if (a.capacidad <= 0 || nivel[a.destino] !== nivel[v] + 1) continue; const enviado = dfs(a.destino, Math.min(disponible, a.capacidad)); if (enviado) { a.capacidad -= enviado; grafo[a.destino][a.inversa].capacidad += enviado; return enviado } } return 0 }
        for (;;) { const enviado = dfs(fuente, Number.MAX_SAFE_INTEGER); if (!enviado) break; flujo += enviado }
    }
}

export function simularPlanificacionFiestas(c: ConfiguracionFiestas, escenario: EscenarioCapacidad, fuentes: FuentesProyeccion): ResultadoFiestas {
    validarConfiguracionFiestas(c, escenario)
    const incidencias: IncidenciaFiestas[] = []
    const produccion = [...c.dias].filter(d => d.produccion).sort((a, b) => a.fecha.localeCompare(b.fecha))
    const copia: EscenarioCapacidad = structuredClone(escenario)
    for (const u of unidades) copia.unidades[u].jornadas = produccion.map(d => d.jornadas[u])
    const proyeccion = calcularProyeccion(copia, fuentes)
    const capacidades: CapacidadFranja[] = []
    for (const [i, d] of produccion.entries()) for (const u of unidades) {
        const resultado = proyeccion.resultados.find(x => x.unidad === u)!
        const capacidadFisica = resultado.jornadas[i]?.comprometible
        if (capacidadFisica === null || capacidadFisica === undefined || resultado.factorProyectado === null) { incidencias.push({ codigo: 'CAPACIDAD_SIN_FUENTE', detalle: `${u} ${d.fecha}: CAP-003 no dispone de capacidad comprometible y mix validado.`, gravedad: 'pendiente' }); continue }
        const inicio = fechaMinutos(d.fecha, d.inicioProduccion), fin = fechaMinutos(d.fecha, d.finProduccion)
        const intervalos: Array<[number, number]> = []
        for (let t = inicio; t < fin; t += 30) { const hasta = Math.min(t + 30, fin); if (!d.pausas.some(p => t < fechaMinutos(d.fecha, p.hasta) && hasta > fechaMinutos(d.fecha, p.desde))) intervalos.push([t, hasta]) }
        const totalMin = suma(intervalos.map(([a, b]) => b - a))
        const capacidadMili = Math.floor(capacidadFisica * resultado.factorProyectado * 1000)
        const maxCosto = Math.max(1000, ...c.demanda.filter(x => unidadParaDemanda(x) === u).map(x => costoEsfuerzoMili(x, escenario)))
        if (capacidadMili / maxCosto > 5000) throw new Error(`Capacidad fuera del alcance de simulación en ${u} el ${d.fecha}.`)
        let acumuladoMin = 0, emitido = 0, indice = 0
        for (const [desde, hasta] of intervalos) {
            acumuladoMin += hasta - desde
            const acumuladoCap = Math.floor(capacidadMili * acumuladoMin / totalMin)
            while (acumuladoCap - emitido >= maxCosto) {
                capacidades.push({ id: `${d.fecha}:${u}:${indice++}`, unidad: u, fecha: d.fecha, desde: new Date(desde * 60000).toISOString().slice(11, 16), hasta: new Date(hasta * 60000).toISOString().slice(11, 16), capacidadMili: maxCosto, restanteMili: maxCosto })
                emitido += maxCosto
            }
        }
        if (emitido < capacidadMili && intervalos.length) { const [desde, hasta] = intervalos.at(-1)!; const resto = capacidadMili - emitido; capacidades.push({ id: `${d.fecha}:${u}:${indice}`, unidad: u, fecha: d.fecha, desde: new Date(desde * 60000).toISOString().slice(11, 16), hasta: new Date(hasta * 60000).toISOString().slice(11, 16), capacidadMili: resto, restanteMili: resto }) }
    }
    if (escenario.restriccionesCompartidas.some(r => r.validada)) incidencias.push({ codigo: 'LIMITE_COMPARTIDO', detalle: 'CAP-003 contiene un límite compartido: la asignación por equipos requiere distribuirlo por jornada antes de aprobar.', gravedad: 'pendiente' })
    if (capacidades.length > 10000) throw new Error('Demasiadas franjas para una sola simulación; reducí el período o la capacidad modelada.')
    if (!c.horariosValidados) incidencias.push({ codigo: 'HORARIOS_PENDIENTES', detalle: 'Los horarios de producción y retiro son supuestos editables.', gravedad: 'pendiente' })
    if (!c.preparacionValidada) incidencias.push({ codigo: 'PREPARACION_PENDIENTE', detalle: 'Los tiempos de empaque, enfriamiento y preparación no están validados.', gravedad: 'pendiente' })
    if (!c.refrigeracionValidada) incidencias.push({ codigo: 'REFRIGERACION_PENDIENTE', detalle: 'No se verificó ocupación simultánea de cámaras.', gravedad: 'pendiente' })
    if (!c.reservasActualizadas) incidencias.push({ codigo: 'RESERVAS_PENDIENTES', detalle: 'Falta conciliación automática con reservas reales y cupos publicados.', gravedad: 'pendiente' })
    // La propuesta expresa el cupo físico total del día. Una reserva reemplaza parte
    // de ese mix, aun cuando termine correspondiendo a otra familia o fábrica.
    const reservasPorFecha = new Map<string, number>(), propuestasPorFecha = new Map<string, number>()
    for (const d of c.demanda) { const mapa = d.origen === 'reserva' ? reservasPorFecha : propuestasPorFecha; mapa.set(d.fechaRetiro, (mapa.get(d.fechaRetiro) ?? 0) + planchasDePaquetes(d.paquetes, d.presentacion)) }
    const saldoReserva = new Map(reservasPorFecha), propuestaResidual = new Map<string, number>()
    const propuestasOrdenadas = c.demanda.filter(d => d.origen === 'propuesta').sort((a, b) => escenario.unidades[unidadParaDemanda(a)].factores[a.familia].valor - escenario.unidades[unidadParaDemanda(b)].factores[b.familia].valor)
    for (const d of propuestasOrdenadas) { const planchas = planchasDePaquetes(d.paquetes, d.presentacion), sustituidas = Math.min(planchas, saldoReserva.get(d.fechaRetiro) ?? 0); propuestaResidual.set(d.id, planchas - sustituidas); saldoReserva.set(d.fechaRetiro, (saldoReserva.get(d.fechaRetiro) ?? 0) - sustituidas) }
    for (const [fecha, reservas] of reservasPorFecha) { const cupo = propuestasPorFecha.get(fecha) ?? 0; if (cupo && reservas > cupo) incidencias.push({ codigo: 'RESERVAS_SOBRE_CUPO', detalle: `${fecha}: ${reservas} planchas reservadas superan las ${cupo} propuestas.`, gravedad: 'critica' }) }
    const nodos: NodoDemanda[] = []
    const dias = new Map(c.dias.map(d => [d.fecha, d]))
    for (const d of c.demanda) {
        const dia = dias.get(d.fechaRetiro)!
        if (!dia.retiro) { incidencias.push({ codigo: 'RETIRO_CERRADO', detalle: `No se admiten retiros el ${d.fechaRetiro}.`, demandaId: d.id, gravedad: 'critica' }); continue }
        const hora = d.horaRetiro ?? dia.inicioRetiro
        if (horaMinutos(hora) < horaMinutos(dia.inicioRetiro) || horaMinutos(hora) > horaMinutos(dia.finRetiro)) { incidencias.push({ codigo: 'RETIRO_FUERA_HORARIO', detalle: `Retiro fuera de la franja el ${d.fechaRetiro}.`, demandaId: d.id, gravedad: 'critica' }); continue }
        const cantidad = d.origen === 'reserva' ? planchasDePaquetes(d.paquetes, d.presentacion) : propuestaResidual.get(d.id) ?? 0
        if (!cantidad) continue
        const unidad = unidadParaDemanda(d)
        const componentes = d.componentes ?? [{ familia: d.familia, sandwiches: d.presentacion * d.paquetes }]
        if (componentes.some(x => !escenario.unidades[unidad].factores[x.familia].validado)) incidencias.push({ codigo: 'FACTOR_NO_VALIDADO', detalle: `${d.familia}: esfuerzo pendiente de validación.`, demandaId: d.id, gravedad: 'pendiente' })
        const costo = costoEsfuerzoMili(d, escenario), retiro = fechaMinutos(d.fechaRetiro, hora), preparacion = c.minutosPreparacion[d.familia]
        const elegibles = capacidades.map((x, i) => ({ x, i })).filter(({ x }) => x.unidad === unidad && fechaMinutos(x.fecha, x.hasta) <= retiro - preparacion && fechaMinutos(x.fecha, x.hasta) >= retiro - Math.min(72, c.vidaUtilHoras[d.familia]) * 60).map(({ i }) => i).sort((a, b) => fechaMinutos(capacidades[b].fecha, capacidades[b].hasta) - fechaMinutos(capacidades[a].fecha, capacidades[a].hasta))
        if (!elegibles.length) incidencias.push({ codigo: 'SIN_VENTANA', detalle: `${d.id}: no hay jornada dentro de 72 horas antes del retiro.`, demandaId: d.id, gravedad: 'critica' })
        nodos.push({ id: d.id, costo, retiro, elegibles, cantidad, datos: d })
    }
    nodos.sort((a, b) => (a.datos.origen === 'reserva' ? 0 : 1) - (b.datos.origen === 'reserva' ? 0 : 1) || a.elegibles.length - b.elegibles.length || a.retiro - b.retiro)
    if (suma(nodos.map(x => x.elegibles.length)) > 500000) throw new Error('Demasiadas combinaciones de demanda y franja para una sola simulación.')
    const ocupaciones: Ocupacion[][] = capacidades.map(() => [])
    const restantes = capacidades.map(x => x.capacidadMili)
    const asignar = (n: number, visitados: Set<number>, profundidad: number): boolean => {
        const nodo = nodos[n]
        for (const j of nodo.elegibles) if (restantes[j] >= nodo.costo) { restantes[j] -= nodo.costo; ocupaciones[j].push({ nodo: n, costo: nodo.costo }); return true }
        if (profundidad > 16) return false
        for (const j of nodo.elegibles) {
            if (visitados.has(j)) continue
            for (let k = ocupaciones[j].length - 1; k >= 0; k--) {
                const desplazado = ocupaciones[j][k]
                if (desplazado.nodo === n || !nodos[desplazado.nodo].elegibles.some(otro => otro !== j && !visitados.has(otro))) continue
                const respaldoRestantes = [...restantes], respaldoOcupaciones = ocupaciones.map(x => [...x])
                ocupaciones[j].splice(k, 1); restantes[j] += desplazado.costo
                if (asignar(desplazado.nodo, new Set([...visitados, j]), profundidad + 1) && restantes[j] >= nodo.costo) { restantes[j] -= nodo.costo; ocupaciones[j].push({ nodo: n, costo: nodo.costo }); return true }
                for (let i = 0; i < restantes.length; i++) { restantes[i] = respaldoRestantes[i]; ocupaciones[i] = respaldoOcupaciones[i] }
            }
        }
        return false
    }
    let fallo = false
    for (let n = 0; n < nodos.length && !fallo; n++) for (let p = 0; p < nodos[n].cantidad; p++) {
        const respaldoRestantes = [...restantes], respaldoOcupaciones = ocupaciones.map(x => [...x])
        if (!asignar(n, new Set(), 0)) { for (let i = 0; i < restantes.length; i++) { restantes[i] = respaldoRestantes[i]; ocupaciones[i] = respaldoOcupaciones[i] } fallo = true; break }
    }
    const asignaciones: AsignacionFiestas[] = []
    for (let j = 0; j < capacidades.length; j++) {
        capacidades[j].restanteMili = restantes[j]
        const conteos = new Map<number, number>()
        for (const x of ocupaciones[j]) conteos.set(x.nodo, (conteos.get(x.nodo) ?? 0) + 1)
        for (const [n, cantidad] of conteos) { const x = capacidades[j], nodo = nodos[n]; asignaciones.push({ demandaId: nodo.id, franjaId: x.id, fechaProduccion: x.fecha, finProduccion: x.hasta, unidad: x.unidad, planchas: cantidad, esfuerzo: cantidad * nodo.costo / 1000, antiguedadHoras: (nodo.retiro - fechaMinutos(x.fecha, x.hasta)) / 60 }) }
    }
    if (fallo) {
        // Relajación optimista: cada jornada puede terminar toda su capacidad en
        // cualquier momento de su horario. Si ni así alcanza, la inviabilidad sí
        // está demostrada; la discretización nunca prueba inviabilidad por sí sola.
        const jornadasOptimistas = [...new Map(capacidades.map(x => [`${x.fecha}:${x.unidad}`, { fecha: x.fecha, unidad: x.unidad }])).values()].map(x => ({ ...x, capacidadMili: suma(capacidades.filter(f => f.fecha === x.fecha && f.unidad === x.unidad).map(f => f.capacidadMili)) }))
        const nodosOptimistas = nodos.map(x => ({ ...x, elegibles: jornadasOptimistas.map((j, i) => ({ j, i })).filter(({ j }) => { const d = dias.get(j.fecha)!; const inicio = fechaMinutos(j.fecha, d.inicioProduccion), fin = fechaMinutos(j.fecha, d.finProduccion), limite = x.retiro - c.minutosPreparacion[x.datos.familia], origen = x.retiro - Math.min(72, c.vidaUtilHoras[x.datos.familia]) * 60; return j.unidad === unidadParaDemanda(x.datos) && inicio < limite && fin >= origen }).map(({ i }) => i) }))
        const disponible = flujoMaximo(nodosOptimistas, jornadasOptimistas.map((j, i) => ({ id: String(i), unidad: j.unidad, fecha: j.fecha, desde: '00:00', hasta: '23:59', capacidadMili: j.capacidadMili, restanteMili: j.capacidadMili })))
        const requerido = suma(nodos.map(x => x.cantidad * x.costo))
        incidencias.push({ codigo: disponible < requerido ? 'INVIABILIDAD_CONFIRMADA' : 'SOLUCION_NO_ENCONTRADA', detalle: disponible < requerido ? 'Ni asignando optimistamente toda la capacidad de cada jornada dentro de su ventana alcanza la demanda.' : 'La asignación discreta no encontró solución; una relajación optimista sí tiene capacidad. Revisar manualmente.', gravedad: 'critica' })
    }
    const refrigeracion = (['gutierrez', 'villa_elisa'] as const).map(fabrica => {
        const eventos: Array<{ minuto: number; cambio: number }> = []
        for (const a of asignaciones.filter(x => (x.unidad === 'villa_elisa' ? 'villa_elisa' : 'gutierrez') === fabrica)) eventos.push({ minuto: fechaMinutos(a.fechaProduccion, a.finProduccion), cambio: a.planchas })
        for (const nodo of nodos.filter(x => x.datos.sucursal === fabrica)) { const entregadas = suma(asignaciones.filter(a => a.demandaId === nodo.id).map(a => a.planchas)); if (entregadas) eventos.push({ minuto: nodo.retiro, cambio: -entregadas }) }
        eventos.sort((a, b) => a.minuto - b.minuto || b.cambio - a.cambio)
        let inventario = 0, pico = 0
        for (const evento of eventos) { inventario += evento.cambio; pico = Math.max(pico, inventario) }
        const capacidad = c.capacidadRefrigeracion?.[fabrica] ?? null
        const exceso = capacidad === null ? null : Math.max(0, pico - capacidad)
        if (exceso) incidencias.push({ codigo: 'CAMARA_SATURADA', detalle: `${fabrica}: pico de ${pico} planchas supera capacidad ${capacidad} por ${exceso}.`, gravedad: 'critica' })
        return { fabrica, picoPlanchas: pico, capacidad, exceso }
    })
    const stock = c.demanda.filter(x => x.origen === 'propuesta').map(x => { const planchas = planchasDePaquetes(x.paquetes, x.presentacion); return { fecha: x.fechaRetiro, sucursal: x.sucursal, familia: x.familia, presentacion: x.presentacion, paquetes: x.paquetes, planchas, sandwiches: planchas * 8, esfuerzo: planchas * escenario.unidades[unidadParaDemanda(x)].factores[x.familia].valor } })
    const criticas = incidencias.some(x => x.gravedad === 'critica'), pendientes = incidencias.some(x => x.gravedad === 'pendiente')
    return { estado: fallo ? incidencias.some(x => x.codigo === 'INVIABILIDAD_CONFIRMADA') ? 'inviabilidad_confirmada' : 'solucion_no_encontrada' : criticas ? 'restricciones_incumplidas' : pendientes ? 'datos_insuficientes' : 'factible', capacidades, asignaciones, incidencias, refrigeracion, stock,
        totalPlanchas: suma(stock.map(x => x.planchas)), totalEsfuerzo: suma(stock.map(x => x.esfuerzo)), planchasReservadas: suma([...reservasPorFecha.values()]), planchasAsignadas: suma(asignaciones.map(x => x.planchas)), esfuerzoAsignado: suma(asignaciones.map(x => x.esfuerzo)),
        aprobable: !fallo && !criticas && !pendientes && !!c.demanda.length && claves(escenario.unidades).every(u => u === 'gutierrez' || escenario.unidades[u as UnidadSimulacion].referencia === 'manual') }
}
