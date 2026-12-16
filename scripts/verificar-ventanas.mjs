// Ejecutar con node scripts/verificar-ventanas.mjs en Windows con Edge.
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'

const css = readFileSync('app/globals.css', 'utf8')
const produccion = readFileSync('app/(dashboard)/produccion/pantalla/pantalla.module.css', 'utf8')
    .replaceAll(':global(html[data-ventana-erp])', 'html[data-ventana-erp]')
const casos = []
casos.push({ ancho: 1000, alto: 260, tipo: 'produccion' })
for (const [ancho, alto] of [[1250,530],[920,400],[680,500],[430,360],[430,260],[1440,900]]) {
    for (const tipo of ['directo','formulario','pestanas']) casos.push({ ancho, alto, tipo })
}

function ejemplo(tipo) {
    if (tipo === 'produccion') return `<!doctype html><html data-ventana-erp><style>${css}${produccion}</style>
        <div class="pantalla"><div style="flex:none;height:210px">Producción</div>
        <div class="tablaScroll"><div style="height:800px">Lotes</div></div></div>
        <script>
            const panel = document.querySelector('.pantalla')
            const tabla = document.querySelector('.tablaScroll')
            panel.scrollTop = tabla.scrollTop = 800
            const ok = panel.scrollTop > 0 && tabla.scrollTop > 0 && tabla.clientHeight >= 170
                && getComputedStyle(panel).overflowY === 'auto'
            parent.postMessage({indice:location.search.slice(1), ok}, location.origin)
        </script></html>`
    const contenido = `
        <div class="modal-body" style="max-height:60vh;overflow:auto">
            <div class="factura-cabecera" style="display:grid;gap:16px">
                <select><option>Central</option></select><select><option>Proveedor</option></select>
                <input placeholder="Remito"><input type="date">
            </div>
            <div class="table-container"><table class="table" style="min-width:960px"><tr><td>Insumos</td></tr></table></div>
            <div style="height:1200px"></div><input placeholder="Último campo">
        </div>
        <div class="modal-footer">
            <button class="btn">Guardar borrador</button><button class="btn">Cancelar</button>
            <button class="btn btn-primary">Registrar transferencia</button>
        </div>`
    return `<!doctype html><html data-ventana-erp><style>${css} *{animation:none!important}</style>
        <div class="modal-overlay"><div class="modal" style="max-width:800px">
            <div class="modal-header"><h2>Registrar egreso</h2><button>×</button></div>
            ${tipo === 'pestanas' ? '<div style="flex:none;height:46px">Datos personales</div>' : ''}
            ${tipo === 'directo' ? contenido : '<form>'+contenido+'</form>'}
        </div></div>
        <script>
            const modal = document.querySelector('.modal')
            const cuerpo = document.querySelector('.modal-body')
            const tabla = document.querySelector('.table-container')
            const visible = el => {
                const r = el.getBoundingClientRect()
                const m = modal.getBoundingClientRect()
                return r.top >= m.top-1 && r.bottom <= m.bottom+1 && r.left >= 0 && r.right <= innerWidth
            }
            const accionesVisibles = [...document.querySelectorAll('.modal-footer button')].every(visible)
            const fechaLegible = document.querySelector('input[type=date]').clientWidth >= 170
            cuerpo.scrollTop = cuerpo.scrollHeight
            if (innerHeight <= 350) modal.scrollTop = modal.scrollHeight
            const ok = [...document.querySelectorAll('.modal-footer button')].every(visible)
                && tabla.scrollWidth > tabla.clientWidth && modal.scrollWidth <= modal.clientWidth
                && accionesVisibles && fechaLegible
                && (innerHeight <= 350 || (cuerpo.scrollTop > 0 && visible(cuerpo.lastElementChild)))
            parent.postMessage({indice:location.search.slice(1), ok}, location.origin)
        </script></html>`
}

const pendientes = new Set(casos.map((_, i) => String(i)))
const servidor = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    if (url.pathname === '/') return res.end(`<script>
        onmessage=e=>{if(e.origin===location.origin) fetch('/resultado?'+e.data.indice+'='+e.data.ok)}
        </script>` + casos.map(({ancho,alto}, i) =>
        `<iframe src="/caso?${i}" width="${ancho}" height="${alto}"></iframe>`).join(''))
    if (url.pathname === '/caso') return res.end(ejemplo(casos[Number(url.search.slice(1))].tipo))
    if (url.pathname === '/resultado') {
        const [indice, valor] = url.searchParams.entries().next().value
        if (valor === 'true') pendientes.delete(indice)
        else console.error('Revisar', casos[indice])
        if (!pendientes.size) terminar()
    }
    res.end()
})
servidor.listen(0, '127.0.0.1')
await once(servidor, 'listening')
const perfil = mkdtempSync(join(tmpdir(), 'sc-ventanas-'))
const navegador = spawn(process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ['--headless=new', '--no-first-run', '--disable-gpu', '--user-data-dir='+perfil,
        'http://127.0.0.1:'+servidor.address().port], { stdio: 'ignore' })
const limite = setTimeout(terminar, 15000)
function terminar() {
    clearTimeout(limite)
    console.log(casos.length - pendientes.size, 'de', casos.length, 'casos aprobados')
    process.exitCode = pendientes.size ? 1 : 0
    navegador.kill()
    servidor.close()
    servidor.closeAllConnections()
}
