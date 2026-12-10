export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs' && (process.env.SANTA_CATALINA_SERVER === '1' || (process.env.NODE_ENV === 'production' && process.argv.includes('start')))) {
        if (process.env.MP_REPORTES_AUTO !== 'false') {
            const { iniciarReportesMP } = await import('./lib/mercadopago-worker')
            iniciarReportesMP()
        }
        if (process.env.SHEETS_CAJA_AUTO !== 'false') {
            const { iniciarGoogleSheetsCaja } = await import('./lib/google-sheets-caja-worker')
            iniciarGoogleSheetsCaja()
        }
        if (process.env.SHEETS_STOCK_AUTO !== 'false') {
            const { iniciarGoogleSheetsStock } = await import('./lib/google-sheets-stock-worker')
            iniciarGoogleSheetsStock()
        }
        if (process.env.PEDIDOS_ONLINE_EXCEL_AUTO !== 'false') {
            const { iniciarPedidosOnlineExcel } = await import('./lib/pedidos-online-excel-worker')
            iniciarPedidosOnlineExcel()
        }
        if (process.env.VOZ_RECURRENCIAS_AUTO !== 'false') {
            const { iniciarDetectorVoz } = await import('./lib/voz-cliente/recurrencias')
            iniciarDetectorVoz()
        }
    }
}
