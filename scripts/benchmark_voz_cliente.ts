import { performance } from 'node:perf_hooks'
import { calcularEstadisticas, type OpinionEstadistica } from '../lib/voz-cliente/panel-estadisticas'
import { generarCsv } from '../lib/voz-cliente/panel-exportar'

function opinion(i: number): OpinionEstadistica {
    return {
        id: `sintetica-${i}`, createdAt: new Date(Date.UTC(2026, 11, 1 + i % 10, 15)), calificacion: 1 + i % 5,
        recompra: i % 3 ? 'SI' : 'NO', revisadaAt: null, riesgoAlimentario: false, ubicacionId: null,
        modalidad: i % 2 ? 'RETIRO' : 'DELIVERY', prioridad: 'BAJA', ubicacion: null, pedidoExterno: null,
        caso: null, respuestas: [], categorias: [], formulario: { numero: 1 },
    } as OpinionEstadistica
}

for (const n of [1000, 10000, 50000]) {
    const lista = Array.from({ length: n }, (_, i) => opinion(i))
    const antes = process.memoryUsage().heapUsed
    const inicio = performance.now()
    const resumen = calcularEstadisticas(lista, [], 'dia')
    const msEstadisticas = performance.now() - inicio
    const inicioPagina = performance.now()
    const pagina = lista.slice(Math.max(0, n - 20), n)
    const msPaginaMemoria = performance.now() - inicioPagina
    const inicioCsv = performance.now()
    const csv = n <= 10000 ? generarCsv(['ID', 'Estrellas'], lista.map(o => [o.id, o.calificacion])) : null
    const msCsv = csv ? performance.now() - inicioCsv : null
    console.log(JSON.stringify({ n, msEstadisticas: +msEstadisticas.toFixed(1), msPaginaMemoria: +msPaginaMemoria.toFixed(3),
        msCsv: msCsv === null ? null : +msCsv.toFixed(1), csvBytes: csv ? Buffer.byteLength(csv) : null,
        heapDeltaMb: +((process.memoryUsage().heapUsed - antes) / 1048576).toFixed(1), total: resumen.kpis.total, pagina: pagina.length }))
}
