import * as X from 'xlsx'
import type { obtenerReporteReservasFiestas } from '@/lib/services/reporte-reservas-fiestas.service'

type Reporte = Awaited<ReturnType<typeof obtenerReporteReservasFiestas>>
type Valor = string | number | X.CellObject
const formula = (f: string, v: number, z = '#,##0'): X.CellObject => ({ t: 'n', f, v, z })
const fecha = (dia: string): X.CellObject => ({ t: 'n', v: Date.parse(dia + 'T00:00:00Z') / 86400000 + 25569, z: 'dd/mm/yyyy' })

export function excelFiestas(d: Pick<Reporte, 'filtros' | 'porDiaPaquete' | 'porDiaSabor' | 'insumosSemanales' | 'incidencias' | 'calidad' | 'fuente' | 'actualizado'>, dias: Reporte['porDia']) {
    const libro = X.utils.book_new()
    function hoja(nombre: string, filas: Valor[][], filtro = true) {
        const h = X.utils.aoa_to_sheet(filas)
        h['!cols'] = filas[0].map((_, i) => ({ wch: Math.min(75, filas.reduce((w, fila) =>
            Math.max(w, typeof fila[i] === 'string' ? String(fila[i]).length + 4 : 16), 16)) }))
        if (filtro && filas.length > 1) h['!autofilter'] = { ref: h['!ref']! }
        X.utils.book_append_sheet(libro, h, nombre)
        return libro.SheetNames.length
    }
    const p = d.porDiaPaquete, s = d.porDiaSabor, f = d.filtros
    const fin = Math.max(2, p.length + 1)
    const diario = dias.map((x,i) => {
        const sumar = (col: string, v: number) => formula('SUMIF(Paquetes!A$2:A$'+fin+',A'+(i+5)+',Paquetes!'+col+'$2:'+col+'$'+fin+')', v)
        return [fecha(x.fecha), x.pedidos, sumar('D',x.paquetes), sumar('F',x.paquetes), sumar('E',x.planchas), sumar('G',x.planchas), x.estandar, x.personalizados, x.premium, x.comunes, x.sinDesglose]
    })
    hoja('Proyección', [
        ['Reservas de fiestas', 'Cambio previsto', 'Editá B2 como porcentaje. Se redondea hacia arriba por fecha, sede y presentación.'],
        ['Ajuste de demanda', { t:'n', v:0, z:'0%' }, 'Los gráficos comparan reservas y proyección. Ver alcance en Filtros.'],
        [],
        ['Entrega','Pedidos','Paquetes','Paquetes previstos','Planchas','Planchas previstas','Estándar','Personalizados','Planchas Premium','Planchas comunes','Sin desglose'],
        ...diario,
        ['Total', ...'BCDEFGHIJK'.split('').map((c,i)=>formula('SUM('+c+'5:'+c+(4+dias.length)+')',diario.reduce((a,row)=>a+Number(typeof row[i+1]==='number'?row[i+1]:(row[i+1] as X.CellObject).v),0)))]
    ], false)
    hoja('Paquetes', [['Entrega','Sede','Presentación','Paquetes','Planchas','Paquetes previstos','Planchas previstas'],
        ...p.map((x,i)=>[fecha(x.fecha),x.ubicacion,x.nombre,x.paquetes,x.planchas,
            formula("ROUNDUP(D"+(i+2)+"*MAX(0,1+'Proyección'!$B$2),0)",x.paquetes),
            formula('F'+(i+2)+'*E'+(i+2)+'/D'+(i+2),x.planchas)])])
    hoja('Sabores', [['Entrega','Sede','Sabor','Tipo','Planchas'], ...s.map(x=>[fecha(x.fecha),x.ubicacion,x.nombre,x.tipo,x.planchas])])
    const moneda = '"$" #,##0.00'
    const detalle = d.insumosSemanales.flatMap(w => w.insumos.map(x => ({ w, x })))
    hoja('Insumos semanales', [['Desde','Hasta','Insumo','Unidad','Estimado','Proyección proporcional','Cobertura','Precio unitario','Costo estimado','Costo proyectado'],
        ...detalle.map(({w,x},i) => {
            const n = i + 2
            return [fecha(w.desde),fecha(w.hasta),x.nombre,x.unidad,x.cantidad,
                formula("E"+n+"*MAX(0,1+'Proyección'!$B$2)",x.cantidad,'#,##0.0000'),
                w.pendientes.length?'Parcial':'Sin pendientes',x.precioUnitario ?? 'Sin precio',
                ...['E','F'].map(col => x.costo == null ? 'Sin calcular' : formula(`ROUND(${col}${n}*H${n},2)`,x.costo,moneda))]
        })])
    hoja('Costos', [['Desde','Hasta','Cobertura','Costo estimado','Costo proyectado'],
        ...d.insumosSemanales.map((w,i) => [fecha(w.desde),fecha(w.hasta),w.pendientes.length?'Parcial':'Sin pendientes',
            ...['I','J'].map(col => w.costo == null ? 'Sin calcular' : formula(`SUMIF('Insumos semanales'!A$2:A$${detalle.length+1},A${i+2},'Insumos semanales'!${col}$2:${col}$${detalle.length+1})`,w.costo,moneda))]),
        ['Período','',d.insumosSemanales.some(w=>w.pendientes.length)?'Parcial':'Sin pendientes',
            ...['D','E'].map(col => d.insumosSemanales.some(w=>w.costo!=null) ? formula(`SUM(${col}2:${col}${d.insumosSemanales.length+1})`,d.insumosSemanales.reduce((a,w)=>a+(w.costo??0),0),moneda) : 'Sin calcular')]],false)
    hoja('Pendientes', [['Desde','Hasta','Pedido','Motivo'],
        ...d.insumosSemanales.flatMap(w=>w.pendientes.map(m=>[fecha(w.desde),fecha(w.hasta),'',m])),
        ...d.incidencias.map(x=>[fecha(x.fecha),fecha(x.fecha),x.id,x.motivo])])
    hoja('Filtros', [['Alcance','Valor'],['Desde',fecha(f.desde)],['Hasta',fecha(f.hasta)],['Sede',f.ubicacion||'Todas'],['Modalidad',f.modalidad||'Todas'],['Estado',f.estado||'Todos los no cancelados'],['Tipo',f.tipo||'Todos'],['Fuente',d.fuente],['Lectura',String(d.actualizado)],['Filas sin fecha válida',d.calidad.sinFechaEntrega],['Incidencias',d.incidencias.length],['Insumos','Escala proporcional sin redondeo por paquete. Revisá Pendientes.'],['Tablas dinámicas','Arrastrá Entrega o Sede a Columnas. Actualizá después de editar la base.']],false)
    const pivotes: { hoja: number, base: string, campo: string, medida: string, valores: string[], totales: number[] }[] = []
    function dinamica(base: string, campo: string, medida: string, filas: {nombre:string, cantidad:number}[]) {
        if (!filas.length) return
        const mapa = new Map<string,number>()
        for (const x of filas) mapa.set(x.nombre,(mapa.get(x.nombre)??0)+x.cantidad)
        const totales = [...mapa.values()]
        const n = hoja('Por '+campo.toLowerCase(),[[campo,'Total '+medida], ...mapa, ['Total general',totales.reduce((a,b)=>a+b,0)]],false)
        pivotes.push({hoja:n,base,campo,medida,valores:[...mapa.keys()],totales})
    }
    dinamica('Paquetes','Presentación','Paquetes',p.map(x=>({nombre:x.nombre,cantidad:x.paquetes})))
    dinamica('Sabores','Sabor','Planchas',s.map(x=>({nombre:x.nombre,cantidad:x.planchas})))
    // SheetJS conserva las celdas y fórmulas. Se agregan las partes OOXML de gráficos y tablas dinámicas.
    const zip = X.CFB.read(new Uint8Array(X.write(libro,{type:'array',bookType:'xlsx'})),{type:'array'})
    const m = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    const rel = (id:string,tipo:string,dest:string)=>`<Relationship Id="${id}" Type="${r}/${tipo}" Target="${dest}"/>`
    const add = (path:string,xml:string)=>X.CFB.utils.cfb_add(zip,path,new TextEncoder().encode(xml))
    const relaciones = (path:string,xml:string)=>add('xl/'+path+'.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+xml+'</Relationships>')
    function insertar(path:string, cierre:string, xml:string) {
        const entry = X.CFB.find(zip,'/'+path)!
        const contenido = new TextDecoder().decode(new Uint8Array(entry.content))
        if (!contenido.includes(cierre)) throw Error(path)
        entry.content = new TextEncoder().encode(contenido.replace(cierre,()=>xml+cierre))
        entry.size = entry.content.length
    }
    function parte(path:string,tipo:string,xml:string) {
        add('xl/'+path+'.xml',xml)
        insertar('[Content_Types].xml','</Types>',`<Override PartName="/xl/${path}.xml" ContentType="application/vnd.openxmlformats-officedocument.${tipo}+xml"/>`)
    }
    const esc = (v:string)=>v.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
    const caches = pivotes.map(({hoja:n,base,medida,valores},i)=>{
        const id=i+1, ref=libro.Sheets[base]['!ref']!
        const campos = (X.utils.sheet_to_json(libro.Sheets[base],{header:1}) as string[][])[0]
        const items = valores.map((_,j)=>'<item x="'+j+'"/>').join('')
        const rows = valores.map((_,j)=>'<i><x v="'+j+'"/></i>').join('')
        const cache = 'pivotCacheDefinition'+id+'.xml'
        insertar('xl/_rels/workbook.xml.rels','</Relationships>',rel('cache'+id,'pivotCacheDefinition','pivotCache/'+cache))
        relaciones('worksheets/_rels/sheet'+n+'.xml',rel('pivot'+id,'pivotTable','../pivotTables/pivotTable'+id+'.xml'))
        relaciones('pivotTables/_rels/pivotTable'+id+'.xml',rel('def'+id,'pivotCacheDefinition','../pivotCache/'+cache))
        parte('pivotCache/pivotCacheDefinition'+id,'spreadsheetml.pivotCacheDefinition',
            `<pivotCacheDefinition xmlns="${m}" saveData="0" refreshOnLoad="1" recordCount="0"><cacheSource type="worksheet"><worksheetSource ref="${ref}" sheet="${base}"/></cacheSource><cacheFields count="${campos.length}">${campos.map((c,j)=>'<cacheField name="'+c+'">'+(j===2?'<sharedItems count="'+valores.length+'">'+valores.map(v=>'<s v="'+esc(v)+'"/>').join('')+'</sharedItems>':'<sharedItems/>')+'</cacheField>').join('')}</cacheFields></pivotCacheDefinition>`)
        parte('pivotTables/pivotTable'+id,'spreadsheetml.pivotTable',
            `<pivotTableDefinition xmlns="${m}" name="Reservas${id}" cacheId="${id}" dataCaption="Valores"><location ref="A1:B${valores.length+2}" firstHeaderRow="1" firstDataRow="1" firstDataCol="1"/><pivotFields count="${campos.length}">${campos.map((c,j)=>j===2?'<pivotField axis="axisRow" showAll="0"><items count="'+(valores.length+1)+'">'+items+'<item t="default"/></items></pivotField>':c===medida?'<pivotField dataField="1" showAll="0"/>':'<pivotField showAll="0"/>').join('')}</pivotFields><rowFields count="1"><field x="2"/></rowFields><rowItems count="${valores.length+1}">${rows}<i t="grand"><x/></i></rowItems><colItems count="1"><i><x/></i></colItems><dataFields count="1"><dataField name="Total ${medida}" fld="${campos.indexOf(medida)}" subtotal="sum"/></dataFields><pivotTableStyleInfo name="PivotStyleMedium9" showRowHeaders="1" showColHeaders="1"/></pivotTableDefinition>`)
        return '<pivotCache cacheId="'+id+'" r:id="cache'+id+'"/>'
    }).join('')
    insertar('xl/workbook.xml','</workbook>','<calcPr fullCalcOnLoad="1"/>'+(caches?'<pivotCaches>'+caches+'</pivotCaches>':''))
    const ns='http://schemas.openxmlformats.org/drawingml/2006/'
    insertar('xl/worksheets/sheet1.xml','</worksheet>','<drawing r:id="draw"/>')
    relaciones('worksheets/_rels/sheet1.xml',rel('draw','drawing','../drawings/drawing1.xml'))
    relaciones('drawings/_rels/drawing1.xml', [1,2].map(i=>rel('chart'+i,'chart','../charts/chart'+i+'.xml')).join(''))
    const anchors = ['CD','EF'].map((cols,i)=>{
        const id=i+1
        const series = cols.split('').map((col,j)=>`<ser><idx val="${j}"/><order val="${j}"/><tx><v>${libro.Sheets['Proyección'][col+'4'].v}</v></tx><cat><numRef><f>'Proyección'!$A$5:$A$${dias.length+4}</f></numRef></cat><val><numRef><f>'Proyección'!$${col}$5:$${col}$${dias.length+4}</f></numRef></val></ser>`).join('')
        parte('charts/chart'+id,'drawingml.chart',`<chartSpace xmlns="${ns}chart"><chart><plotArea><layout/><barChart><barDir val="col"/><grouping val="clustered"/>${series}<axId val="1"/><axId val="2"/></barChart><catAx><axId val="1"/><scaling><orientation val="minMax"/></scaling><axPos val="b"/><numFmt formatCode="dd/mm" sourceLinked="0"/><crossAx val="2"/></catAx><valAx><axId val="2"/><scaling><orientation val="minMax"/></scaling><axPos val="l"/><majorGridlines/><crossAx val="1"/></valAx></plotArea><legend><legendPos val="b"/></legend></chart></chartSpace>`)
        const pos=(col:number,row:number)=>`<col>${col}</col><colOff>0</colOff><row>${row}</row><rowOff>0</rowOff>`
        return `<twoCellAnchor><from>${pos(i*5,dias.length+6)}</from><to>${pos(i*5+5,dias.length+22)}</to><graphicFrame macro=""><nvGraphicFramePr><cNvPr id="${id}" name="Demanda ${id}"/><cNvGraphicFramePr/></nvGraphicFramePr><xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xfrm><a:graphic><a:graphicData uri="${ns}chart"><c:chart xmlns:c="${ns}chart" r:id="chart${id}"/></a:graphicData></a:graphic></graphicFrame><clientData/></twoCellAnchor>`
    }).join('')
    parte('drawings/drawing1','drawing',`<wsDr xmlns="${ns}spreadsheetDrawing" xmlns:a="${ns}main" xmlns:r="${r}">${anchors}</wsDr>`)
    return new Uint8Array(X.CFB.write(zip,{type:'array',fileType:'zip',compression:true}))
}
